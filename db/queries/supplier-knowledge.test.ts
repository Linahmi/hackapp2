import { expect, mock, test } from "bun:test"
import { drizzle } from "drizzle-orm/pg-proxy"

const queries: { sql: string; params: unknown[] }[] = []
let rows: unknown[][] = []
const db = drizzle(async (sql, params) => {
  queries.push({ sql, params })
  return { rows }
})
mock.module("../index", () => ({ db }))
const { getSupplierKnowledge } = await import("./supplier-knowledge")

test("one query, limited to the user's own requests, whatever the number of suppliers and campaigns", async () => {
  const offer = ["CHF", 10, null, "2026-01-03 00:00:00", "100.00", "10.00"]
  rows = [
    ["s1", "Acme", "2026-01-01 00:00:00", "REPLIED", ...offer, null, true],
    ["s1", "Acme", "2026-01-02 00:00:00", "SENT", null, null, null, null, null, null, null, false],
    ["s2", "Beta", null, "PENDING", null, null, null, null, null, null, null, false],
  ]
  expect(await getSupplierKnowledge("user-1", ["s1", "s2"])).toMatchObject([
    { supplierId: "s1", name: "Acme", rfqsSent: 2, rfqsAnswered: 1, timesSelected: 1, medianResponseHours: { value: 48, n: 1 } },
  ])
  expect(queries).toHaveLength(1)
  const [{ sql, params }] = queries
  expect(sql).toMatch(/where \("procurement_request"."user_id" = \$\d+ and "rfq_message"."supplier_id" in \(\$\d+, \$\d+\)\)$/)
  expect(sql).toContain(`"supplier_selection"."quotation_id" = "quotation"."id" and "supplier_selection"."status" <> $1`)
  expect(params).toEqual(["REJECTED", "user-1", "s1", "s2"])
  // What the model read must not even be loaded.
  expect(sql).not.toContain(`"extracted"`)
})

test("no suppliers, no query", async () => {
  queries.length = 0
  expect(await getSupplierKnowledge("user-1", [])).toEqual([])
  expect(queries).toHaveLength(0)
})
