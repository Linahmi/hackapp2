import { expect, mock, test } from "bun:test"

const id = "11111111-1111-4111-8111-111111111111"
const other = "22222222-2222-4222-8222-222222222222"
let batches: unknown[][] = []
let approvers: object[] = []
let row: object = {}
const mail = mock<(message: { subject: string; text: string }) => Promise<object>>(async () => ({ ok: true }))
const notify = mock<(notification: { payload: object }) => Promise<void>>(async () => {})
let batchError: unknown = null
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
      if (batchError) throw batchError
    },
    query: {
      quotation: {
        findFirst: async () => ({
          id, supplierId: "s", totalPrice: "100", unitPrice: "1", currency: "CHF",
          campaign: { requestId: "r" }, supplier: { name: "A" }, ...row,
        }),
      },
      supplierSelection: { findFirst: async () => ({ id: "old", quotationId: other }) },
      approver: { findMany: async () => approvers },
      rfqCampaign: { findMany: async () => [{ quotations: [{ id }, { id: other }] }] },
    },
  },
}))
mock.module("@/lib/env", () => ({ env: { BETTER_AUTH_URL: "http://localhost" } }))
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => ({ user: { id: "u", name: "U" } }) } } }))
mock.module("@/lib/mailgun", () => ({ buildMailgunSender: () => "U", sendRfqEmail: mail }))
// The policy and the approver thresholds are the real ones.
const { getRequiredApprovers, listApproversForOwner } = await import("@/db/queries/approvers")
const { policyDocument } = await import("@/db/queries/quotations")
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: {},
  createNotification: notify,
  getCompanySettings: async () => null,
  getRequestById: async () => ({ id: "r", title: "t", userId: owner }),
  getRequiredApprovers,
  listApproversForOwner,
  listQuotationsForRequest: async () => [{ supplierId: "s" }, { supplierId: "s2" }],
  logAuditEvent: audit,
  policyDocument,
}))
const { POST } = await import("./route")

let owner: string | null = "u"
const select = () => {
  batches = []
  audit.mockClear()
  mail.mockClear()
  notify.mockClear()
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

const values = (totalPrice: number | null) => ({ currency: "CHF", totalPrice })
const withDocument = (typed: string, extracted: number | null, reviewed: number | null = extracted) => ({
  attachmentUrl: "https://files.test/a.pdf",
  documentExtraction: { extracted: values(extracted), reviewed: values(reviewed) },
  totalPrice: typed,
  unitPrice: typed,
})
const boss = (thresholdAmount: string) => ({
  approverUserId: "boss", approverUser: { name: "B", email: "b@t.test" }, thresholdAmount, thresholdCurrency: "CHF",
})

test("a typed total below the document total cannot skip approval", async () => {
  approvers = [boss("25000")]
  for (const document of [
    withDocument("24000", 25500),
    withDocument("24000", 25500, 24000), // the buyer confirmed the lower amount
    { ...withDocument("24000", 25500), documentExtraction: null }, // never read
    withDocument("24000", null, 24000), // only the buyer's word
  ]) {
    row = document
    expect(await (await select()).json()).toMatchObject({ requiresApproval: true, approverCount: 1 })
  }

  // A personal threshold inside the buyer's own tier uses the document total too.
  approvers = [boss("24000")]
  row = withDocument("23500", 24500)
  expect(await (await select()).json()).toMatchObject({ requiresApproval: true })
  approvers = [boss("24500")]
  expect(await (await select()).json()).toMatchObject({ requiresApproval: false })
})

test("approvers see the assessed and the typed amount only when they differ", async () => {
  approvers = [boss("0")]
  row = withDocument("24000.00", 25500)
  await select()
  expect(mail.mock.calls[0][0].subject).toContain("25,500.00 CHF")
  expect(mail.mock.calls[0][0].text).toContain("Amount: 25,500.00 CHF\nThe supplier typed 24,000.00 CHF")
  expect(notify.mock.calls[0][0].payload).toMatchObject({ totalPrice: "25500.00", typedTotalPrice: "24000.00" })

  row = withDocument("24000.00", 24000)
  await select()
  expect(mail.mock.calls[0][0].text).not.toContain("The supplier typed")
  expect(notify.mock.calls[0][0].payload).not.toHaveProperty("typedTotalPrice")
})

test("without approvers the buyer is told the step that helps, and nothing is written", async () => {
  approvers = []
  for (const [document, step] of [
    [{ ...withDocument("100", 100), documentExtraction: null }, "Check document"],
    [withDocument("24000", 25500), "Add an approver"],
    [withDocument("100", null), "Add an approver"],
  ] as const) {
    row = document
    const res = await select()
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(new RegExp(`${step}.*select the supplier again`))
    expect(batches).toEqual([])
  }
  row = withDocument("100", 100)
  expect(await (await select()).json()).toMatchObject({ requiresApproval: false })
})

test("a failed write is not reported or audited as a selection", async () => {
  batchError = new Error("connection lost")
  await expect(select()).rejects.toThrow("connection lost")
  expect(audit).not.toHaveBeenCalled()
})

test("the loser of two selections at the same moment is told so", async () => {
  for (const error of [{ code: "23505" }, { cause: { code: "23505" } }]) {
    batchError = Object.assign(new Error("duplicate key"), error)
    const res = await select()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain("same moment")
    expect(audit).not.toHaveBeenCalled()
    expect(mail).not.toHaveBeenCalled()
  }
})

test("nobody can select for a request without an owner", async () => {
  owner = null
  expect((await select()).status).toBe(403)
  owner = "u"
  expect(batches).toEqual([])
})
