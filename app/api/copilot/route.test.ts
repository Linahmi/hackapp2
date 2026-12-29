import { beforeEach, expect, mock, test } from "bun:test"

import type { runCopilot } from "@/lib/copilot/agent"

let user: string | null
let fails: boolean
const run = mock(async (options: Parameters<typeof runCopilot>[0]) => {
  if (fails) throw new Error("quota")
  return {
    abstained: false, answer: "ok", proposals: [], sources: [], unknownRefs: [], unverifiedNumbers: [], model: "m", steps: 1,
    raw: { text: "secret raw text", known: [] }, tools: [{ name: "list_requests", input: {}, output: { secret: options.userId } }], usage: { inputTokens: 1, outputTokens: 1 },
  }
})
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => user && { user: { id: user } } } } }))
mock.module("@/lib/copilot/data", () => ({ copilotData: {} }))
mock.module("@/lib/copilot/agent", () => ({ runCopilot: run }))
const { POST } = await import("./route")

const post = (body: unknown) => POST(new Request("http://localhost/api/copilot", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }))
const ask = (content = "Hello", role = "user") => ({ role, content })

beforeEach(() => {
  user = "ana"
  fails = false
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
