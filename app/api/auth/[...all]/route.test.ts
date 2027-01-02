import { beforeEach, expect, mock, test } from "bun:test"

let counts: Record<string, number>
const reached = mock(async (request: Request) => Response.json(await request.json().catch(() => null)))
mock.module("@/lib/auth", () => ({ auth: { handler: reached } }))
mock.module("@/db/queries/rate-limits", () => ({
  secondsToWait: async (name: string, who: string) => ((counts[`${name}:${who}`] = (counts[`${name}:${who}`] ?? 0) + 1) > 3 ? 60 : 0),
}))
const { GET, POST } = await import("./route")

const signIn = (email: string, address: string, type = "application/json", path = "sign-in/email") =>
  POST(
    new Request(`http://localhost/api/auth/${path}`, {
      method: "POST",
      body: type === "application/json" ? JSON.stringify({ email, password: "guess" }) : new URLSearchParams({ email, password: "guess" }).toString(),
      headers: { "content-type": type, "x-forwarded-for": address },
    }),
  )

beforeEach(() => {
  counts = {}
  reached.mockClear()
})

test("guessing one password from many addresses is stopped, whatever the spelling of the email", async () => {
  const answers = []
  for (let i = 0; i < 5; i++) answers.push((await signIn(i % 2 ? "Ana@Example.com" : "ana@example.com", `10.0.0.${i}`)).status)
  expect(answers).toEqual([200, 200, 200, 429, 429])
  expect((await signIn("ben@example.com", "10.0.0.9")).status).toBe(200)
})

test("trying many accounts from one address is stopped", async () => {
  for (let i = 0; i < 3; i++) expect((await signIn(`user${i}@example.com`, "10.0.0.1")).status).toBe(200)
  expect((await signIn("user4@example.com", "10.0.0.1")).status).toBe(429)
  expect((await signIn("user5@example.com", "10.0.0.1", "application/json", "sign-up/email")).status).toBe(429)
})

test("a form body, which would hide the email from the limit, is refused", async () => {
  expect((await signIn("ana@example.com", "10.0.0.1", "application/x-www-form-urlencoded")).status).toBe(415)
  expect(reached).not.toHaveBeenCalled()
})

test("the sign-in code still receives the body, and signing out and reading the session are never limited", async () => {
  expect(await (await signIn("ana@example.com", "10.0.0.1")).json()).toEqual({ email: "ana@example.com", password: "guess" })
  counts = {}
  for (let i = 0; i < 6; i++) {
    expect((await signIn("", "10.0.0.1", "application/json", "sign-out")).status).toBe(200)
    expect((await GET(new Request("http://localhost/api/auth/get-session"))).status).toBe(200)
  }
  expect(counts).toEqual({})
})
