import { expect, mock, test } from "bun:test"

let userId = "buyer"
const OWNERLESS = "00000000-0000-4000-8000-000000000001"
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => ({ user: { id: userId } }) } } }))
mock.module("@/lib/procurement-quotations", () => ({ getBuyerQuotations: async () => [], summarizeRequest: () => null }))
mock.module("@/lib/procurement-rfq-campaign", () => ({ sendProcurementRfqCampaign: async () => { throw new Error("must not send") } }))
mock.module("@/db/queries", () => ({
  getCompanySettings: async () => null,
  getLatestSelectionForRequest: async () => null,
  listApprovalsForSelection: async () => [],
  getRequestById: async (id: string) => ({ id, userId: id === OWNERLESS ? null : "buyer" }),
  isApproverForRequest: async (user: string) => user === "approver",
}))
const { GET: quotations } = await import("./quotations/route")
const { GET: selection } = await import("./selection/route")
const { POST: sendRfq } = await import("../../send-rfq/route")
const { getProcurementWorkflowExport } = await import("@/lib/procurement-export")

const get = (route: typeof quotations, as: string, requestId = "r") => {
  userId = as
  return route(new Request("http://localhost/"), { params: Promise.resolve({ requestId }) })
}

test("the buyer and the approver can read quotations, others cannot", async () => {
  for (const route of [quotations, selection]) {
    expect((await get(route, "buyer")).status).toBe(200)
    expect((await get(route, "approver")).status).toBe(200)
    expect((await get(route, "stranger")).status).toBe(403)
  }
})

test("only the buyer is offered supplier selection", async () => {
  expect((await (await get(quotations, "buyer")).json()).canSelect).toBe(true)
  expect((await (await get(quotations, "approver")).json()).canSelect).toBe(false)
})

test("a request whose owner deleted their account is not open to everybody", async () => {
  for (const route of [quotations, selection]) {
    expect((await get(route, "stranger", OWNERLESS)).status).toBe(403)
    expect((await get(route, "approver", OWNERLESS)).status).toBe(200)
  }
  expect(await getProcurementWorkflowExport(OWNERLESS, "stranger")).toEqual({ ok: false, reason: "forbidden" })
  userId = "stranger"
  const rfq = { requestId: OWNERLESS, messages: [{ supplierId: OWNERLESS, supplierEmail: "sales@example.com", subject: "RFQ", body: "Hello" }] }
  const send = await sendRfq(new Request("http://localhost/", { method: "POST", body: JSON.stringify(rfq) }))
  expect(send.status).toBe(403)
})
