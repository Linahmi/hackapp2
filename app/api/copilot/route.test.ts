import { beforeEach, expect, mock, spyOn, test } from "bun:test"

import type { runCopilot } from "@/lib/copilot/agent"

let user: string | null
let fails: boolean
const run = mock(async (options: Parameters<typeof runCopilot>[0]) => {
  options.trace!.attempts.push({ model: "m", ms: 5, error: fails ? "TimeoutError" : null, inputTokens: 1, outputTokens: 1 })
  if (fails) throw new Error("quota")
  return {
    abstained: false, answer: "ok", proposals: [], sources: [], unknownRefs: [], unverifiedNumbers: [], model: "m", steps: 1,
    raw: { text: "secret raw text", known: [] }, tools: [{ name: "list_requests", input: {}, output: { secret: options.userId } }], usage: { inputTokens: 1, outputTokens: 1 },
  }
})
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => user && { user: { id: user } } } } }))
mock.module("@/lib/env", () => ({ env: {} }))
mock.module("@/lib/copilot/data", () => ({ copilotData: {} }))
mock.module("@/lib/copilot/agent", () => ({ COPILOT_PROMPT_VERSION: "v", runCopilot: run }))
// The real recorder runs here, on a database that refuses or keeps the row.
let noTable: boolean
let rows: Record<string, unknown>[]
let background: Promise<void> | undefined
mock.module("@/db", () => ({
  db: {
    insert: () => ({
      values: async (row: Record<string, unknown>) => {
        if (noTable) throw new Error("Failed query", { cause: new Error('relation "ai_run" does not exist') })
        rows.push(row)
      },
    }),
  },
}))
mock.module("next/server", () => ({ after: (work: () => Promise<void>) => void (background = work()) }))
const { POST } = await import("./route")

const post = (body: unknown) => POST(new Request("http://localhost/api/copilot", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }))
const ask = (content = "Hello", role = "user") => ({ role, content })

beforeEach(() => {
  user = "ana"
  fails = false
  noTable = false
  rows = []
  run.mockClear()
})

test("nobody without a session reaches the model", async () => {
  user = null
  expect((await post({ messages: [ask()] })).status).toBe(401)
  expect(run).not.toHaveBeenCalled()
})

test("bad input is refused before the model is called", async () => {
  const bad = [
    "not json", null, {}, { messages: [] }, { messages: [ask("  ")] }, { messages: [ask("x".repeat(2001))] },
    { messages: Array.from({ length: 13 }, () => ask()) }, { messages: [ask("Do it", "system")] },
    { messages: [ask(), ask("Done", "assistant")] }, { messages: [{ role: "user", content: [{ type: "file" }] }] },
  ]
  for (const body of bad) expect((await post(body)).status).toBe(400)
  expect(run).not.toHaveBeenCalled()
})

test("the user comes from the session, and raw tool outputs stay on the server", async () => {
  const response = await post({ messages: [ask()], userId: "ben" })
  expect(response.status).toBe(200)
  expect(run.mock.calls[0][0]).toMatchObject({ userId: "ana", messages: [ask()] })
  const text = await response.text()
  expect(text).not.toContain("secret")
  expect(JSON.parse(text).tools).toEqual(["list_requests"])
})

test("a failing model gives a plain error", async () => {
  fails = true
  const response = await post({ messages: [ask()] })
  expect(response.status).toBe(502)
  expect(await response.text()).not.toContain("quota")
})

test("the answer carries the id of its run, and the run holds no question", async () => {
  const { runId } = await (await post({ messages: [ask("How much are the oak desks?")] })).json()
  await background
  expect(rows).toMatchObject([{ id: runId, task: "copilot", userId: "ana", status: "ok" }])
  expect(JSON.stringify(rows)).not.toContain("oak")
  fails = true
  await post({ messages: [ask()] })
  await background
  expect(rows[1]).toMatchObject({ model: null, status: "failed" })
})

test("the copilot answers when its run cannot be stored", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {})
  noTable = true
  const response = await post({ messages: [ask()] })
  await background
  expect(response.status).toBe(200)
  expect((await response.json()).answer).toBe("ok")
  expect(log).toHaveBeenCalledTimes(1)
  log.mockRestore()
})
