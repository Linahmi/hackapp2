import { beforeEach, expect, mock, spyOn, test } from "bun:test"
import { drizzle } from "drizzle-orm/pg-proxy"

let queries: { sql: string; params: unknown[] }[]
let task: (() => Promise<void>) | undefined
let broken: "table" | "after" | null
const db = drizzle(async (sql, params) => {
  if (broken === "table") throw new Error('relation "ai_run" does not exist')
  queries.push({ sql, params })
  return { rows: [] }
})
mock.module("../index", () => ({ db }))
mock.module("next/server", () => ({
  after: (work: () => Promise<void>) => {
    if (broken === "after") throw new Error("outside a request scope")
    task = work
  },
}))
const { recordAiRun } = await import("./ai-runs")

const id = "11111111-1111-4111-8111-111111111111"
const attempt = (model: string, error: string | null) => ({ model, ms: 100, error, inputTokens: 10, outputTokens: 5 })
const record = (...attempts: ReturnType<typeof attempt>[]) =>
  recordAiRun({ id, task: "request", userId: "ana", input: "secret chairs", promptVersion: "v1", trace: { attempts, checks: { dropped: ["currency"] } } })

beforeEach(() => {
  queries = []
  task = undefined
  broken = null
})

test("a run is stored after the response, with its hash and totals but not its input", async () => {
  record(attempt("a", "TimeoutError"), attempt("b", null))
  expect(queries).toEqual([])
  await task!()
  expect(queries).toHaveLength(1)
  const { params } = queries[0]
  expect(params).toContain(new Bun.CryptoHasher("sha256").update("secret chairs").digest("hex"))
  expect(params).toEqual(expect.arrayContaining([id, "request", "ana", "v1", "b", 20, 10, 200, "ok"]))
  expect(params).toContain(JSON.stringify([attempt("a", "TimeoutError"), attempt("b", null)]))
  expect(JSON.stringify(queries)).not.toContain("secret chairs")
})

test("a run where every model failed has no model", async () => {
  record(attempt("a", "TimeoutError"))
  await task!()
  expect(queries[0].params).toContain("failed")
  expect(queries[0].params).not.toContain("a")
})

test("nothing is stored when no model was called", () => {
  record()
  expect(task).toBeUndefined()
})

test("a missing table or request scope is logged and never thrown", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {})
  broken = "table"
  record(attempt("a", null))
  await task!()
  expect(log.mock.calls.at(-1)![0]).toContain('relation "ai_run" does not exist')
  broken = "after"
  record(attempt("a", null))
  expect(log).toHaveBeenCalledTimes(2)
  log.mockRestore()
})
