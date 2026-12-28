import { expect, mock, test } from "bun:test"
import { drizzle } from "drizzle-orm/pg-proxy"

let update = ""
const db = drizzle(async (query) => {
  update = query.split("do update set")[1]!.split("returning")[0]!
  return { rows: [["supplier-id"]] }
})
mock.module("../index", () => ({ db }))
const { upsertSupplier } = await import("./suppliers")

const found = { name: "Acme", domain: "acme.test" }

test("a repeated search does not overwrite saved values with null", async () => {
  await upsertSupplier({ ...found, website: null, email: null, country: null, metadata: null })
  expect(update).toContain(`"name"`)
  for (const column of ["website", "email", "country", "metadata"]) {
    expect(update).not.toContain(`"${column}"`)
  }
})

test("new values still replace saved ones", async () => {
  await upsertSupplier({ ...found, email: "sales@acme.test", country: "CH" })
  expect(update).toContain(`"email"`)
  expect(update).toContain(`"country"`)
})
