import { beforeEach, expect, mock, test } from "bun:test"
import { drizzle } from "drizzle-orm/pg-proxy"
import * as schema from "../procurement-schema"

let queries: { sql: string; params: unknown[] }[] = []
let rows: unknown[][] = []
const db = drizzle(
  async (sql, params) => {
    queries.push({ sql, params })
    return { rows }
  },
  { schema },
)
mock.module("../index", () => ({ db }))
const { extendResponseLink, getActionSnapshot, getLastShownActions, listActionFeedback } = await import("./actions")

beforeEach(() => {
  queries = []
  rows = []
})

test("the snapshot takes three queries, all limited to the user", async () => {
  expect(await getActionSnapshot("user-1")).toEqual({ approvals: [], requests: [] })
  expect(queries).toHaveLength(3)
  for (const { params } of queries) expect(params).toContain("user-1")
  expect(queries.filter(({ sql }) => sql.includes("limit"))).toHaveLength(2)
})

test("feedback is looked up per user, type and key", async () => {
  rows = [["k1"]]
  expect(await listActionFeedback("user-1", "action_dismissed", ["k1", "k2"])).toEqual(new Set(["k1"]))
  expect(queries[0].params).toEqual(["action_dismissed", "user-1", "k1", "k2"])
  queries = []
  expect(await listActionFeedback("user-1", "action_dismissed", [])).toEqual(new Set())
  expect(queries).toHaveLength(0)
})

test("the last shown list is read per user, newest first", async () => {
  expect(await getLastShownActions("user-1")).toBeUndefined()
  expect(queries[0].params).toEqual(["actions_shown", "user-1", 1])
  expect(queries[0].sql).toContain(`order by "audit_event"."created_at" desc`)
  rows = [[{ userId: "user-1", rankerVersion: "v", shown: [{ key: "a", position: 1 }, { key: "b", position: 2 }] }]]
  expect(await getLastShownActions("user-1")).toEqual({ rankerVersion: "v", keys: ["a", "b"] })
})

test("the update itself refuses used links and answered messages", async () => {
  expect(await extendResponseLink("m1", new Date())).toBe(false)
  expect(queries).toHaveLength(1)
  const where = queries[0].sql.split(" where ").slice(1).join(" where ")
  expect(queries[0].sql).toStartWith(`update "supplier_response_token" set "expires_at" =`)
  expect(where).toContain(`"used_at" is null`)
  expect(where).toContain(`not exists (select "id" from "quotation"`)
  expect(where).toContain(`"rfq_message"`)
  expect(queries[0].params).toContain("OPENED")
  expect(queries[0].params).not.toContain("REPLIED")
  rows = [["t1"]]
  expect(await extendResponseLink("m1", new Date())).toBe(true)
})
