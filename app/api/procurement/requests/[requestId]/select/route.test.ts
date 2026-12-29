import { expect, mock, test } from "bun:test"

const id = "11111111-1111-4111-8111-111111111111"
const other = "22222222-2222-4222-8222-222222222222"
let batches: unknown[][] = []
let approvers: object[] = []
let batchFails = false
const audit = mock(async () => {})

// Any write that is awaited outside db.batch throws.
const write = () => {
  const query = {
    values: () => query,
    set: () => query,
    where: () => query,
    then: () => {
      throw new Error("write outside the batch")
    },
  }
  return query
}
mock.module("@/db", () => ({
  db: {
    insert: write,
    update: write,
    batch: async (queries: unknown[]) => {
      batches.push(queries)
      if (batchFails) throw new Error("connection lost")
    },
    query: {
      quotation: {
        findFirst: async () => ({
          id, supplierId: "s", totalPrice: "100", unitPrice: "1", currency: "CHF",
          campaign: { requestId: "r" }, supplier: { name: "A" },
        }),
      },
      supplierSelection: { findFirst: async () => ({ id: "old", quotationId: other }) },
      rfqCampaign: { findMany: async () => [{ quotations: [{ id }, { id: other }] }] },
    },
  },
}))
mock.module("@/lib/env", () => ({ env: { BETTER_AUTH_URL: "http://localhost" } }))
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => ({ user: { id: "u", name: "U" } }) } } }))
mock.module("@/lib/mailgun", () => ({ buildMailgunSender: () => "U", sendRfqEmail: async () => ({ ok: true }) }))
mock.module("@/lib/procurement-policy", () => ({ evaluateAwardPolicy: () => ({ escalations: [] }) }))
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: {},
  createNotification: async () => {},
  getCompanySettings: async () => null,
  getRequestById: async () => ({ id: "r", title: "t", userId: "u" }),
  getRequiredApprovers: async () => approvers,
  listApproversForOwner: async () => approvers,
  listQuotationsForRequest: async () => [],
  logAuditEvent: audit,
  policyDocument: () => ({}),
}))
const { POST } = await import("./route")

const select = () => {
  batches = []
  audit.mockClear()
  return POST(
    new Request("http://localhost/", {
      method: "POST",
      body: JSON.stringify({ quotationId: id, justification: "a justification long enough", force: true }),
    }),
    { params: Promise.resolve({ requestId: "r" }) },
  )
}

test("replacing a selection is written in one batch", async () => {
  expect(await (await select()).json()).toMatchObject({ ok: true, requiresApproval: false })
  // selection, old selection, chosen quotation, other quotation, request
  expect(batches.map((batch) => batch.length)).toEqual([5])

  approvers = [{ approverUserId: "boss", approverUser: { name: "B", email: "b@t.test" } }]
  expect(await (await select()).json()).toMatchObject({ requiresApproval: true, approverCount: 1 })
  expect(batches.map((batch) => batch.length)).toEqual([6])
})

test("a failed write is not reported or audited as a selection", async () => {
  batchFails = true
  await expect(select()).rejects.toThrow("connection lost")
  expect(audit).not.toHaveBeenCalled()
})
