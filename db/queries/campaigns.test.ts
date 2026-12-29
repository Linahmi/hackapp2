import { expect, mock, test } from "bun:test"
import { drizzle } from "drizzle-orm/pg-proxy"

import * as procurement from "../procurement-schema"
import * as auth from "../schema"

let params: unknown[] = []
const db = drizzle(async (_sql, values) => {
  params = values
  return { rows: [] }
}, { schema: { ...auth, ...procurement } })
mock.module("../index", () => ({ db }))
const { getMessageByMailgunId } = await import("./campaigns")

test("a webhook id matches the stored id with or without angle brackets", async () => {
  for (const id of ["1@mg.example.test", "<1@mg.example.test>"]) {
    await getMessageByMailgunId(id)
    expect(params).toEqual(expect.arrayContaining(["1@mg.example.test", "<1@mg.example.test>"]))
  }
})
