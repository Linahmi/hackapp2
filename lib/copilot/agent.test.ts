import { expect, test } from "bun:test"
import { MockLanguageModelV3 } from "ai/test"

import { fixtureData, id, TODAY } from "@/evals/copilot/fixture"
import { newTrace } from "../ai-trace"
import { MAX_STEPS, runCopilot } from "./agent"

type Generate = MockLanguageModelV3["doGenerate"]
type Content = Awaited<ReturnType<Generate>>["content"]
const reply = (content: Content): Awaited<ReturnType<Generate>> => ({
  content,
  finishReason: { unified: content[0].type === "tool-call" ? "tool-calls" : "stop", raw: undefined },
  usage: { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 5, text: 5, reasoning: undefined } },
  warnings: [],
})
const call = (toolName: string, input: object): Content => [{ type: "tool-call", toolCallId: crypto.randomUUID(), toolName, input: JSON.stringify(input) }]
const say = (text: string): Content => [{ type: "text", text }]
const scripted = (...contents: Content[]) => {
  let step = 0
  return new MockLanguageModelV3({ doGenerate: async () => reply(contents[Math.min(step++, contents.length - 1)]) })
}
const ask = (userId: string, ...models: MockLanguageModelV3[]) =>
  runCopilot({ data: fixtureData, messages: [{ role: "user", content: "Question" }], models, today: TODAY, userId })
const chairs = `request:${id("request chairs")}`

test("the answer is checked against the tools that ran", async () => {
  const nordic = `quotation:${id("quotation chairs nordic")}`
  const result = await ask("ana", scripted(call("compare_quotations", { request: chairs }), say(`Nordic costs CHF 38,400, not CHF 31,000 [${nordic}].`)))
  expect(result).toMatchObject({ answer: "Nordic costs CHF 38,400, not CHF 31,000 [1].", unverifiedNumbers: ["31,000"], steps: 2, usage: { inputTokens: 20, outputTokens: 10 } })
  expect(result.sources).toMatchObject([{ ref: nordic, href: `/requests/${id("request chairs")}/compare` }])
})

test("with claim checks, a figure from another field is flagged and the model is told to name fields", async () => {
  const bureau = `quotation:${id("quotation chairs bureau")}`
  const model = scripted(call("compare_quotations", { request: chairs }), say(`Its document states CHF 39,600 [${bureau}#document.total]. They typed CHF 39,600 [${bureau}#typedTotal].`), say(`It states CHF 36,000 [${bureau}#document.total].`))
  const question = { claims: true, data: fixtureData, messages: [{ role: "user" as const, content: "Question" }], models: [model], today: TODAY, userId: "ana" }
  expect(await runCopilot(question)).toMatchObject({ answer: "Its document states CHF 39,600 [1]. They typed CHF 39,600 [1].", unverifiedNumbers: ["39,600"] })
  expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain("#document.total")
  // The app's own mode is unchanged.
  const plain = scripted(say("Hello."))
  await ask("ana", plain)
  expect(JSON.stringify(plain.doGenerateCalls[0].prompt)).not.toContain("#document.total")
})

test("a model that names another user still gets the session user's records", async () => {
  const result = await ask("ben", scripted(call("get_request", { request: chairs, userId: "ana" }), say(`It costs 38,400 [${chairs}].`)))
  expect(result.tools[0].output).toEqual({ error: "Not found in this user's records." })
  expect(result).toMatchObject({ sources: [], unknownRefs: [chairs], unverifiedNumbers: ["38,400"] })
})

test("the loop ends, and its last step may not call a tool", async () => {
  const model = new MockLanguageModelV3({
    doGenerate: async ({ toolChoice }) => reply(toolChoice?.type === "none" ? say(" ") : call("list_requests", {})),
  })
  const result = await ask("ana", model)
  expect(model.doGenerateCalls).toHaveLength(MAX_STEPS)
  expect(model.doGenerateCalls.at(-1)!.toolChoice).toEqual({ type: "none" })
  expect(result.answer).toContain("No answer was found")
})

test("the second model takes over without the first one's drafts", async () => {
  const to = `message:${id("message chairs sitwell")}`
  let step = 0
  const broken = new MockLanguageModelV3({
    doGenerate: async () => {
      if (step++) throw new Error("down")
      return reply(call("draft_follow_up", { request: chairs, to, question: null }))
    },
  })
  const trace = newTrace()
  const models = [broken, scripted(say("Hello."))]
  const result = await runCopilot({ data: fixtureData, messages: [{ role: "user", content: "Question" }], models, today: TODAY, trace, userId: "ana" })
  expect(result.proposals).toEqual([])
  // The first model was billed for the step it finished.
  expect(trace).toMatchObject({
    attempts: [{ error: "Error", inputTokens: 10, outputTokens: 5 }, { error: null, inputTokens: 10, outputTokens: 5 }],
    checks: { unverifiedNumbers: 0, unknownRefs: 0, abstained: false },
  })
  expect(ask("ana", new MockLanguageModelV3({ doGenerate: async () => Promise.reject(new Error("down")) }))).rejects.toThrow("down")
})
