import { beforeEach, expect, mock, test } from "bun:test"
import { RANKER_VERSION, type ActionSnapshot } from "@/lib/action-ranking"

const ago = (days: number) => new Date(Date.now() - days * 86_400_000)
const expiresAt = ago(-20)
const empty: ActionSnapshot = { approvals: [], requests: [] }
const silent = (n: number): ActionSnapshot["requests"][number]["messages"][number] => ({
  id: `m${n}`, responseTokens: [{ expiresAt, usedAt: null }], sentAt: ago(6), status: "SENT", subject: "RFQ",
  supplier: { name: `S${n}`, status: "ACTIVE" }, supplierEmail: "s@s.test", supplierId: `s${n}`,
})
let user: string | null
let snapshots: Record<string, ActionSnapshot>
type Event = { type: string; requestId?: string; metadata: { key: string; userId: string; rankerVersion: string; shown: { key: string }[] } }
let events: Event[]
let shownLog: Event[]
let brokenLog: boolean
let pending: Promise<void>

mock.module("next/server", () => ({ after: (work: () => Promise<void>) => void (pending = work()) }))
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => user && { user: { id: user } } } } }))
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: { ACTION_ACCEPTED: "accepted", ACTION_DISMISSED: "dismissed", ACTIONS_SHOWN: "shown" },
  getActionSnapshot: async (userId: string) => snapshots[userId] ?? empty,
  listActionFeedback: async (userId: string, type: string, keys: string[]) =>
    new Set(events.filter((e) => e.type === type && e.metadata.userId === userId && keys.includes(e.metadata.key)).map((e) => e.metadata.key)),
  getLastShownActions: async (userId: string) => {
    if (brokenLog) throw new Error("database down")
    const last = shownLog.findLast((e) => e.metadata.userId === userId)?.metadata
    return last && { rankerVersion: last.rankerVersion, keys: last.shown.map((s) => s.key) }
  },
  logAuditEvent: async (event: Event) => void (event.type === "shown" ? shownLog : events).push(event),
}))
const { GET, POST } = await import("./route")

const list = async () => (await (await GET(new Request("http://localhost/"))).json()).actions as { key: string; kind: string }[]
const send = async (body: unknown) => (await POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }))).status
const withMessages = (count: number): ActionSnapshot => ({
  approvals: [],
  requests: [{ id: "r1", hasActiveSelection: false, messages: Array.from({ length: count }, (_, i) => silent(i)), quotations: [], status: "RFQ_SENT", structuredData: null, title: "Desks" }],
})

beforeEach(() => {
  user = "owner"
  events = []
  shownLog = []
  brokenLog = false
  snapshots = { owner: withMessages(2) }
})

test("one RFQ cannot fill the list, and an approval is never cut", async () => {
  snapshots.owner = withMessages(15)
  expect(await list()).toHaveLength(3)

  const [request] = withMessages(3).requests
  const requests = Array.from({ length: 5 }, (_, i) => ({ ...request, id: `r${i}`, structuredData: { budget: { amount: 2_000_000, currency: "CHF", type: "total" } } }))
  snapshots.owner = { approvals: [], requests }
  expect(await list()).toHaveLength(10)

  const quotation = {
    id: "q", currency: "CHF", document: { attached: false, extracted: null, reviewed: null }, leadTimeDays: null, moq: null,
    submittedAt: ago(1), supplier: { name: "S", status: "ACTIVE" as const }, supplierId: "s", totalPrice: "100", unitPrice: "100",
  }
  snapshots.owner.approvals = [{ id: "a", createdAt: ago(0), quotation, request }]
  expect((await list()).at(-1)?.kind).toBe("decide_approval")
})

test("both methods need a session", async () => {
  user = null
  expect((await GET(new Request("http://localhost/"))).status).toBe(401)
  expect(await send({ key: "x", decision: "dismiss" })).toBe(401)
})

test("only a key from the caller's own current list is accepted", async () => {
  const [{ key }] = await list()
  expect(await send({ key, decision: "delete" })).toBe(400)
  expect(await send(null)).toBe(400)
  expect(await send({ key: "decide_approval:someone-else", decision: "dismiss" })).toBe(404)
  user = "stranger"
  expect(await send({ key, decision: "dismiss" })).toBe(404)
  expect(events).toEqual([])
})

test("stored feedback is computed by the server, whatever the client sends", async () => {
  const key = (await list())[1].key
  expect(await send({ key, decision: "accept", kind: "fake", score: 999, position: 1, requestId: "other", userId: "other" })).toBe(200)
  expect(await send({ key, decision: "accept" })).toBe(200)
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ type: "accepted", requestId: "r1", metadata: { key, kind: "chase_rfq", position: 2, rankerVersion: RANKER_VERSION, userId: "owner" } })
  expect(events[0].metadata).not.toMatchObject({ score: 999 })
  expect(await list()).toHaveLength(2)
})

test("a dismissal is stored once, holds for that user only, and ends when the situation changes", async () => {
  const [{ key }] = await list()
  expect(await send({ key, decision: "dismiss" })).toBe(200)
  expect(await send({ key, decision: "dismiss" })).toBe(200)
  expect(events).toHaveLength(1)
  expect((await list()).map((a) => a.key)).not.toContain(key)

  snapshots.colleague = snapshots.owner
  user = "colleague"
  expect((await list()).map((a) => a.key)).toContain(key)

  user = "owner"
  snapshots.owner.requests[0].messages[0].responseTokens[0] = { expiresAt: ago(-30), usedAt: null }
  expect(await list()).toHaveLength(2)
})

test("the shown list is logged once, and again only when it changes", async () => {
  const load = async () => {
    const actions = await list()
    await pending
    return actions
  }
  const [first, second] = await load()
  await load()
  expect(shownLog).toHaveLength(1)
  expect(shownLog[0].requestId).toBeUndefined()
  expect(shownLog[0].metadata).toMatchObject({
    userId: "owner",
    rankerVersion: RANKER_VERSION,
    shown: [{ key: first.key, kind: "chase_rfq", position: 1, score: expect.any(Number) }, { key: second.key, position: 2 }],
  })

  await send({ key: first.key, decision: "dismiss" })
  await load()
  await load()
  expect(shownLog).toHaveLength(2)

  // A new ranker version is a new list, even with the same actions.
  shownLog[1].metadata.rankerVersion = "older"
  await load()
  expect(shownLog).toHaveLength(3)

  // An empty list is worth a row only after a list with something in it.
  snapshots.owner = empty
  await load()
  await load()
  expect(shownLog.at(-1)?.metadata.shown).toEqual([])
  expect(shownLog).toHaveLength(4)
  user = "newcomer"
  await load()
  expect(shownLog).toHaveLength(4)
})

test("a failing log does not break the list", async () => {
  brokenLog = true
  const { error } = console
  console.error = () => {}
  expect(await list()).toHaveLength(2)
  await pending
  console.error = error
  expect(shownLog).toEqual([])
})

test("only the most pressing offer of a request is shown, and the next one after a dismissal", async () => {
  const values = { currency: null, leadTimeDays: null, moq: null, paymentTerms: null, quantity: null, totalPrice: 100, unitPrice: null }
  const offer = (id: string, days: number) => {
    const read = { ...values, validUntil: ago(-days).toISOString().slice(0, 10) }
    return {
      id, currency: "CHF", document: { attached: true, extracted: read, reviewed: read }, leadTimeDays: null, moq: null,
      submittedAt: ago(1), supplier: { name: id, status: "ACTIVE" as const }, supplierId: id, totalPrice: "100", unitPrice: "100",
    }
  }
  snapshots.owner = { approvals: [], requests: [{ ...withMessages(0).requests[0], quotations: [offer("late", 5), offer("soon", 1)] }] }
  const [action, ...rest] = await list()
  expect(rest).toEqual([])
  expect(action.key).toStartWith("decide_offer:soon")
  await send({ key: action.key, decision: "dismiss" })
  expect((await list())[0].key).toStartWith("decide_offer:late")
})
