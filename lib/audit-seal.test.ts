import { expect, mock, test } from "bun:test"

const env = { BETTER_AUTH_SECRET: "a-secret-that-is-not-in-the-database" }
mock.module("@/lib/env", () => ({ env }))
const { checkSeals, sealOf } = await import("./audit-seal")

const event = (n: number, requestId: string | null = "r1") => ({
  id: `${requestId}-e${n}`, requestId, campaignId: null, type: "APPROVAL_DECIDED", message: `Event ${n}`, metadata: { decision: "REJECTED" } as unknown, createdAt: new Date(n * 1000),
})
function trail() {
  const events = [event(1), event(2), event(3), event(1, "r2"), event(5, null)]
  const position: Record<string, number> = {}
  const seals = events.map((e) => {
    const scope = e.requestId ?? "none"
    position[scope] = (position[scope] ?? 0) + 1
    return { eventId: e.id, scope, position: position[scope], seal: sealOf(e, scope, position[scope]) as string | null }
  })
  return { events, seals }
}
const problems = ({ events, seals }: ReturnType<typeof trail>) => checkSeals(events, seals).problems

test("an untouched trail has no problems, and events from before the first seal are only counted", () => {
  const t = trail()
  t.events.push({ ...event(0), id: "old" })
  expect(checkSeals(t.events, t.seals)).toEqual({ before: 1, problems: [], sealed: 5 })
  expect(checkSeals([event(1)], [])).toEqual({ before: 1, problems: [], sealed: 0 })
})

test("changing any part of an event shows", () => {
  const changes = { type: "X", message: "X", metadata: { decision: "APPROVED" }, createdAt: new Date(2001), campaignId: "c", requestId: "r2" }
  for (const change of Object.entries(changes)) {
    const t = trail()
    Object.assign(t.events[1], Object.fromEntries([change]))
    expect(problems(t)).toEqual([expect.stringContaining("was changed")])
  }
})

test("deleting an event shows, with or without its seal", () => {
  const t = trail()
  t.events.splice(1, 1)
  expect(problems(t)).toEqual([expect.stringContaining("was deleted")])
  t.seals.splice(1, 1)
  expect(problems(t)).toEqual([expect.stringContaining("seals 2 to 2 were removed")])
  // Renumbering to close the gap breaks the seal that was moved.
  t.seals[1].position = 2
  expect(problems(t)).toEqual([expect.stringContaining("was changed")])
})

test("an invented event shows, also with a copied, erased or self-made seal", () => {
  const t = trail()
  t.events.push(event(4))
  expect(problems(t)).toEqual([expect.stringContaining("has no seal")])
  for (const seal of [t.seals[2].seal, null, "0".repeat(64)]) {
    expect(problems({ ...t, seals: [...t.seals, { eventId: "r1-e4", scope: "r1", position: 4, seal }] })).toHaveLength(1)
  }
  env.BETTER_AUTH_SECRET = "another-secret"
  const forged = sealOf(t.events.at(-1)!, "r1", 4)
  env.BETTER_AUTH_SECRET = "a-secret-that-is-not-in-the-database"
  expect(problems({ ...t, seals: [...t.seals, { eventId: "r1-e4", scope: "r1", position: 4, seal: forged }] })).toHaveLength(1)
})

test("known limit: removing the newest events together with their seals does not show", () => {
  const t = trail()
  t.events.splice(2, 1)
  t.seals.splice(2, 1)
  expect(problems(t)).toEqual([])
})
