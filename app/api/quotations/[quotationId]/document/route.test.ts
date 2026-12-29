import { beforeEach, expect, mock, test } from "bun:test"

const id = "11111111-1111-4111-8111-111111111111"
const values = {
  currency: "CHF", leadTimeDays: null, moq: null, paymentTerms: null, quantity: null, totalPrice: 100, unitPrice: null, validUntil: null,
}
let user: string | null = "owner"
let stored: Record<string, unknown> | undefined
let selected = false
let file: object = { ok: true, data: new Uint8Array([1]), mediaType: "application/pdf" }
const extract = mock(async () => ({ values, evidence: {}, model: "m" }))
const record = mock<(run: Record<string, unknown>) => void>(() => {})
const audit = mock<(event: { type: string; metadata: Record<string, unknown> }) => Promise<void>>(async () => {})

mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => user && { user: { id: user } } } } }))
mock.module("@/lib/storage", () => ({ readAttachment: async () => file }))
mock.module("@/lib/quotation-extraction", () => ({ extractQuotationDocument: extract, QUOTATION_PROMPT_VERSION: "v", readingAttempts: [] }))
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: { QUOTATION_DOCUMENT_READ: "read", QUOTATION_DOCUMENT_REVIEWED: "reviewed" },
  createDocumentExtraction: async (data: object) => (stored = { ...data, reviewed: null, reviewedAt: null }),
  getDocumentExtraction: async () => stored,
  getQuotationWithRequest: async () => ({
    id, attachmentUrl: "https://files.test/quotations/a.pdf", currency: "CHF", leadTimeDays: null, moq: null,
    totalPrice: "10.00", unitPrice: "10.00", supplier: { name: "A" },
    campaign: { request: { id: "r", userId: "owner", structuredData: null } },
  }),
  isQuotationSelected: async () => selected,
  isApproverForRequest: async (userId: string) => userId === "approver",
  logAuditEvent: audit,
  recordAiRun: record,
  reviewDocumentExtraction: async (_: string, reviewed: object) => !selected && stored && (stored = { ...stored, reviewed, reviewedAt: new Date() }),
}))
const { POST, PUT } = await import("./route")

const call = (handler: typeof POST, body?: unknown, quotationId = id) =>
  handler(new Request("http://localhost/", { method: "POST", body: body ? JSON.stringify(body) : null }), {
    params: Promise.resolve({ quotationId }),
  })

beforeEach(() => {
  user = "owner"
  stored = undefined
  selected = false
  file = { ok: true, data: new Uint8Array([1]), mediaType: "application/pdf" }
  extract.mockClear()
  audit.mockClear()
  record.mockClear()
})

test("only the buyer can spend AI credit; an approver sees the stored result read-only", async () => {
  for (const [who, status] of [[null, 401], ["stranger", 403], ["approver", 403]] as const) {
    user = who
    expect((await call(POST)).status).toBe(status)
    expect((await call(PUT, values)).status).toBe(status)
  }
  expect(extract).not.toHaveBeenCalled()

  user = "owner"
  expect((await call(POST)).status).toBe(200)
  user = "approver"
  expect(await (await call(POST)).json()).toMatchObject({ canReview: false, values })
  expect((await call(PUT, values)).status).toBe(403)
})

test("a document is read once and compared with the typed quotation", async () => {
  const first = await (await call(POST)).json()
  expect(first).toMatchObject({ canReview: true, reviewedAt: null })
  expect(first.checks).toHaveLength(1)
  await call(POST)
  expect(extract).toHaveBeenCalledTimes(1)
  expect(record.mock.calls).toMatchObject([[{ id: stored!.id, task: "document", userId: "owner", requestId: "r", quotationId: id }]])
  expect(audit.mock.calls.map(([event]) => [event.type, event.metadata])).toEqual([
    ["read", { quotationId: id, model: "m", promptVersion: "v", conflicts: ["totalPrice"] }],
  ])
})

test("nothing is stored when the file or the model fails", async () => {
  expect((await call(POST, undefined, "not-a-uuid")).status).toBe(404)
  extract.mockImplementationOnce(async () => { throw new Error("model down") })
  expect((await call(POST)).status).toBe(502)
  expect(record).toHaveBeenCalledTimes(1)
  file = { ok: false, error: "File storage is not configured." }
  expect((await call(POST)).status).toBe(422)
  expect(stored).toBeUndefined()
})

test("confirming validates the values, keeps the original and records the corrections", async () => {
  expect((await call(PUT, values)).status).toBe(409)
  await call(POST)
  expect((await call(PUT, { ...values, totalPrice: -1 })).status).toBe(400)
  const saved = await (await call(PUT, { ...values, totalPrice: 10 })).json()
  expect(saved).toMatchObject({ checks: [], values: { totalPrice: 10 } })
  expect(stored).toMatchObject({ extracted: { totalPrice: 100 } })
  expect(audit.mock.calls.at(-1)![0].metadata.corrections).toEqual([{ field: "totalPrice", extracted: 100, corrected: 10 }])
})

test("a selected quotation's document values can be read but no longer changed", async () => {
  await call(POST)
  selected = true
  const res = await call(PUT, { ...values, totalPrice: 10 })
  expect(res.status).toBe(409)
  expect((await res.json()).error).toContain("already selected")
  expect(stored).toMatchObject({ reviewed: null })
  expect(audit.mock.calls.map(([event]) => event.type)).toEqual(["read"])
  expect(await (await call(POST)).json()).toMatchObject({ canReview: false, values })
})

test("a selection made while the document is being read locks it", async () => {
  extract.mockImplementationOnce(async () => {
    selected = true
    return { values, evidence: {}, model: "m" }
  })
  expect(await (await call(POST)).json()).toMatchObject({ canReview: false })
})
