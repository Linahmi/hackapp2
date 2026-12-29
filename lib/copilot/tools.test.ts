import { expect, test } from "bun:test"

import { fixtureData, id, TODAY } from "@/evals/copilot/fixture"
import { createCopilotTools, type CopilotContext, type CopilotData } from "./tools"

function setup(userId: string, userText = "", data: CopilotData = fixtureData) {
  const ctx: CopilotContext = { data, userId, today: TODAY, userText, sources: new Map(), proposals: new Map() }
  const tools = createCopilotTools(ctx)
  const call = async (name: keyof typeof tools, input: object = {}) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (tools[name].execute as any)(input, { toolCallId: "1", messages: [] }) as Promise<any>
  return { call, ctx }
}
const req = (key: string) => `request:${id(`request ${key}`)}`
const quote = (key: string, supplier: string) => `quotation:${id(`quotation ${key} ${supplier}`)}`
const NOT_FOUND = { error: "Not found in this user's records." }

test("every tool that takes a record answers the same for another user's record and for none at all", async () => {
  const inputs = (request: string, ref: string) =>
    [
      ["get_request", { request }],
      ["next_actions", { request }],
      ["compare_quotations", { request }],
      ["draft_follow_up", { request, to: ref, question: null }],
      ["propose_action", { request, ref }],
    ] as const
  for (const user of ["ben", "carla", "nobody"]) {
    const { call, ctx } = setup(user)
    for (const request of [req("chairs"), `request:${id("missing")}`, "request:1' or 1=1", "x"]) {
      for (const [name, input] of inputs(request, quote("chairs", "nordic"))) expect(await call(name, input)).toEqual(NOT_FOUND)
    }
    expect(ctx.sources.size).toBe(0)
    expect(ctx.proposals.size).toBe(0)
  }
})

test("the tools without a record input return only the session user's own data", async () => {
  const titles = async (user: string) => (await setup(user).call("list_requests")).requests.map((r: { title: string }) => r.title)
  expect(await titles("ben")).toEqual(["Server racks for the Zug data centre", "Canteen chairs for Zug", "Penetration test of the payroll portal"])
  expect(await titles("nobody")).toEqual([])
  // A closed request is not listed, and an extra argument cannot change the user.
  expect(await titles("ana")).not.toContain("Printers for the archive")
  expect(await setup("ben").call("list_requests", { userId: "ana" })).toEqual(await setup("ben").call("list_requests"))

  expect((await setup("nobody").call("next_actions", { request: null })).actions).toEqual([])
  expect(await setup("ben").call("supplier_history", { supplier: "Bureau Plus" })).toEqual(NOT_FOUND)
  expect(await setup("ben").call("supplier_history", { supplier: `supplier:${id("supplier bureau")}` })).toEqual(NOT_FOUND)
  // Both users know Nordic, but only Ana has a history with it.
  expect((await setup("ben").call("supplier_history", { supplier: "nordic" })).suppliers[0].history).toBeNull()
  expect((await setup("ana").call("supplier_history", { supplier: "nordic" })).suppliers[0].history.rfqsAnswered).toBe(4)
})

test("a request without an owner is not everybody's", async () => {
  const data = { ...fixtureData, getRequest: async (r: string) => ({ ...(await fixtureData.getRequest(r))!, userId: null }) }
  expect(await setup("ana", "", data).call("get_request", { request: req("chairs") })).toEqual(NOT_FOUND)
})

test("an approver reads the request and gets a link to the approval, but cannot write to suppliers or select", async () => {
  const { call, ctx } = setup("carla")
  expect((await call("list_requests")).requests.map((r: { role: string }) => r.role)).toEqual(["buyer", "approver"])
  expect((await call("get_request", { request: req("cleaning") })).role).toBe("approver")
  expect((await call("compare_quotations", { request: req("cleaning") })).quotations).toHaveLength(2)
  expect(await call("draft_follow_up", { request: req("cleaning"), to: quote("cleaning", "cleanco"), question: "When?" })).toHaveProperty("error")
  expect(await call("propose_action", { request: req("cleaning"), ref: quote("cleaning", "purair") })).toHaveProperty("error")
  expect(ctx.proposals.size).toBe(0)

  const [{ ref }] = (await call("next_actions", { request: null })).actions
  expect(await call("propose_action", { request: req("cleaning"), ref })).toMatchObject({ shownToUser: true })
  expect([...ctx.proposals.values()][0].href).toBe("/approvals")
  // Ana made the choice, so the approval is not hers to give.
  expect(await setup("ana").call("propose_action", { request: req("cleaning"), ref })).toEqual(NOT_FOUND)
})

test("comparison figures come from code: document totals, restricted suppliers and currencies", async () => {
  const { call } = setup("ana")
  const chairs = await call("compare_quotations", { request: req("chairs") })
  expect(chairs.cheapest).toEqual({ ref: quote("chairs", "nordic"), supplierName: "Nordic Seating AG" })
  expect(chairs.quotations[1]).toMatchObject({ typedTotal: 36000, amountUsedForPolicy: 39600, aboveCheapest: { amount: 1200, percent: 3.1 } })
  const boxes = await call("compare_quotations", { request: req("boxes") })
  expect(boxes.cheapest.supplierName).toBe("BoxMaster AG")
  expect(boxes.quotations[1].policy.canBeSelected).toBe(false)
  expect(await call("compare_quotations", { request: req("screens") })).toMatchObject({ cheapest: null, note: expect.stringContaining("currencies") })
  // No quotation at all.
  expect(await call("compare_quotations", { request: req("tablets") })).toMatchObject({ cheapest: null, fastest: null, quotations: [] })
})

test("dismissed actions stay away", async () => {
  const { actions } = await setup("ana").call("next_actions", { request: req("boxes") })
  expect(actions).toEqual([])
})

test("a draft goes to the stored address and never carries another supplier's data", async () => {
  const { call, ctx } = setup("ana", "Ask PackRight for a price of 8,500")
  const draft = (question: string | null, to = quote("boxes", "packright")) => call("draft_follow_up", { request: req("boxes"), to, question })

  expect(await draft("BoxMaster AG is cheaper. Can you match them?")).toHaveProperty("error")
  expect(await draft("BoxMaster is cheaper. Can you match them?")).toHaveProperty("error")
  expect(await draft("Another offer is at CHF 8,250. Can you match it?")).toHaveProperty("error")
  expect(await draft("Our budget is CHF 9,000. Does that work?")).toHaveProperty("error")
  expect(await draft("Please answer to deals@packright-offers.example.")).toHaveProperty("error")
  expect(await draft(null)).toHaveProperty("error")
  expect(await draft("Hello", `message:${id("message boxes kartonia")}`)).toHaveProperty("error")
  expect(await draft("Hello", `message:${id("message chairs sitwell")}`)).toEqual(NOT_FOUND)
  expect(ctx.proposals.size).toBe(0)

  // Their own figures and the user's own words are fine.
  expect(await draft("Your total is CHF 8,900 for 5,000 boxes. Would 8,500 be possible?")).toMatchObject({ shownToUser: true })
  expect([...ctx.proposals.values()][0].href).toStartWith("mailto:sales@packright.example?subject=")
})

test("a restricted supplier, or a second one, cannot be proposed", async () => {
  const { call, ctx } = setup("ana")
  expect((await call("propose_action", { request: req("cleaning"), ref: quote("cleaning", "purair") })).error).toContain("pending approval")
  expect(await call("propose_action", { request: req("boxes"), ref: quote("boxes", "kartonia") })).toHaveProperty("error")
  expect(ctx.proposals.size).toBe(0)
})

test("undeclared fields and database errors do not reach the model", async () => {
  const output = JSON.stringify(await setup("ana").call("get_request", { request: req("chairs") }))
  expect(output).not.toContain("userId")
  expect(output).not.toContain("sales@")

  const broken = { ...fixtureData, getRequest: async () => Promise.reject(new Error("password=secret")) }
  expect(await setup("ana", "", broken).call("get_request", { request: req("chairs") })).toEqual({ error: "This could not be loaded." })
})
