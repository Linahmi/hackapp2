import { expect, mock, test } from "bun:test"
import { drizzle } from "drizzle-orm/pg-proxy"

let query = { sql: "", params: [] as unknown[] }
const db = drizzle(async (sql, params) => {
  query = { sql, params }
  return { rows: [] }
})
mock.module("../index", () => ({ db }))
const { reviewDocumentExtraction } = await import("./quotations")

test("confirming document values checks for an active selection in the same statement", async () => {
  await reviewDocumentExtraction("q", {} as never, "u")
  expect(query.sql).toMatch(/^update "document_extraction" .* not exists \(select .* from "supplier_selection" where .*"quotation_id" = \$\d+ and .*"status" <> \$\d+/)
  expect(query.params.slice(-3)).toEqual(["q", "q", "REJECTED"])
})
