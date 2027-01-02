import { afterAll, afterEach, expect, spyOn, test } from "bun:test"

import { newTrace } from "./ai-trace"
import { extractProcurementRequirements, procurementFieldKeys } from "./procurement-extraction"
import { extractQuotationDocument } from "./quotation-extraction"

process.env.GOOGLE_GENERATIVE_AI_API_KEY = "fake"
const network = globalThis.fetch
const silence = spyOn(console, "warn").mockImplementation(() => {})
afterEach(() => void (globalThis.fetch = network))
afterAll(() => silence.mockRestore())

const usageMetadata = { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 120 }
const answers = (value: object, finishReason = "STOP", length?: number) =>
  Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value).slice(0, length) }], role: "model" }, finishReason }], usageMetadata })
const reply = (...responses: Response[]) => {
  globalThis.fetch = (async () => responses.shift()!) as unknown as typeof fetch
}
const refuse = () => Response.json({ error: { code: 400, message: "Secret Ltd is not allowed", status: "INVALID_ARGUMENT" } }, { status: 400 })

const says = (value: unknown, quote: string) => ({ value, quote, page: 1 })
const offer = {
  currency: says("CHF", "Total CHF 1200"), unitPrice: null, totalPrice: says(1300, "Total CHF 1200"), totalWithTax: null, quantity: null, leadTime: says({ amount: 3, unit: "weeks" }, "soon"),
  moq: null, validUntil: null, paymentTerms: null, lines: [{ quantity: 2, unitPrice: 600, amount: 1200, quote: "Secret chairs" }], adjustments: [],
}
const file = { data: new Uint8Array([1]), mediaType: "application/pdf" }

test("a document read notes every attempt, a billed answer that was cut off, and the values our code refused", async () => {
  reply(refuse(), answers(offer, "MAX_TOKENS", 50), answers(offer))
  const trace = newTrace()
  await extractQuotationDocument(file, ["a", "b", "c"].map((modelId) => ({ modelId, timeoutMs: 5000 })), trace)
  expect(trace.attempts).toEqual([
    { model: "a", ms: expect.any(Number), error: "AI_APICallError 400", inputTokens: 0, outputTokens: 0 },
    { model: "b", ms: expect.any(Number), error: expect.stringMatching(/^AI_No\w+GeneratedError$/), inputTokens: 100, outputTokens: 20 },
    { model: "c", ms: expect.any(Number), error: null, inputTokens: 100, outputTokens: 20 },
  ])
  expect(trace.checks).toEqual({ dropped: ["totalPrice", "leadTimeDays", "lines"] })
  expect(JSON.stringify(trace)).not.toContain("Secret")
})

test("a document no model could read leaves only failed attempts", async () => {
  reply(refuse())
  const trace = newTrace()
  await expect(extractQuotationDocument(file, [{ modelId: "a", timeoutMs: 5000 }], trace)).rejects.toThrow()
  expect(trace).toMatchObject({ attempts: [{ model: "a", error: "AI_APICallError 400" }], checks: {} })
})

test("a request read notes the fallback, a guessed currency and an unknown place", async () => {
  const request = {
    textForSoftware: [], resourceType: "chairs", quantity: 5, budget: { amount: 100, currency: "CHF", basis: "total" }, deliveryDate: null, specifications: [],
    location: { name: "Nowhereville", countryCode: null }, priority: null, constraints: [], sourceSpans: [],
    confidence: Object.fromEntries(procurementFieldKeys.map((f) => [f, 1])),
  }
  reply(refuse(), answers(request))
  const trace = newTrace()
  await extractProcurementRequirements("5 chairs for 100 in Nowhereville", [], { mode: "verify", today: "2027-01-11", trace })
  expect(trace.attempts.map((a) => a.error)).toEqual(["AI_APICallError 400", null])
  expect(trace.checks).toEqual({ dropped: ["currency", "location"] })
})

test("the fast mode without a parser calls no model, so there is no run", async () => {
  delete process.env.PROCUREMENT_FAST_SLM_ENDPOINT
  const trace = newTrace()
  await extractProcurementRequirements("5 chairs", [], { trace })
  expect(trace.attempts).toEqual([])
})
