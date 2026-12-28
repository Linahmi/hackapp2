import { expect, mock, test } from "bun:test"

let userId = "buyer"
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => ({ user: { id: userId } }) } } }))
mock.module("@/lib/procurement-quotations", () => ({ getBuyerQuotations: async () => [] }))
mock.module("@/db/queries", () => ({
  getLatestSelectionForRequest: async () => null,
  getRequestById: async (id: string) => ({ id, userId: "buyer" }),
  isApproverForRequest: async (user: string) => user === "approver",
}))
const { GET: quotations } = await import("./quotations/route")
const { GET: selection } = await import("./selection/route")

const get = (route: typeof quotations, as: string) => {
  userId = as
  return route(new Request("http://localhost/"), { params: Promise.resolve({ requestId: "r" }) })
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
