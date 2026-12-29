import { createHmac } from "crypto"
import { afterAll, beforeEach, expect, mock, test } from "bun:test"

const env: Record<string, string | undefined> = {}
mock.module("./env", () => ({ env }))
const { sendRfqEmail, verifyMailgunSignature } = await import("./mailgun")

// Stands in for Mailgun. Every request is sent here, whatever host the code asked for.
let answer: () => Response = () => Response.json({})
let received: { path: string; auth: string | null; form: FormData }[] = []
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    received.push({
      path: new URL(request.url).pathname,
      auth: request.headers.get("authorization"),
      form: await request.formData(),
    })
    return answer()
  },
})
let hosts: string[] = []
const realFetch = globalThis.fetch
globalThis.fetch = Object.assign(
  (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    hosts.push(url.origin)
    return realFetch(new URL(url.pathname, server.url), init)
  },
  { preconnect: realFetch.preconnect },
)
afterAll(() => {
  globalThis.fetch = realFetch
  return server.stop(true)
})

const email = { to: "supplier@example.test", subject: "RFQ", text: "Hello" }

const now = String(Math.floor(Date.now() / 1000))
const sign = (key: string) => ({
  timestamp: now,
  token: "webhook-token",
  signature: createHmac("sha256", key).update(`${now}webhook-token`).digest("hex"),
})

beforeEach(() => {
  for (const name of Object.keys(env)) delete env[name]
  Object.assign(env, {
    MAILGUN_API_KEY: "fake-key",
    MAILGUN_DOMAIN: "mg.example.test",
    MAILGUN_WEBHOOK_SIGNING_KEY: "test-key",
  })
  received = []
  hosts = []
  answer = () => Response.json({ id: "<1@mg.example.test>", message: "Queued. Thank you." })
})

test("accepts a webhook signed with our key", () => {
  expect(verifyMailgunSignature(sign("test-key"))).toBe(true)
})

test("refuses wrong, short and non-string signatures", () => {
  expect(verifyMailgunSignature(sign("other-key"))).toBe(false)
  for (const signature of ["", "abc", undefined, null, 1, {}]) {
    expect(verifyMailgunSignature({ ...sign("test-key"), signature: signature as string })).toBe(false)
  }
})

test("refuses every webhook when the signing key is unset", () => {
  delete env.MAILGUN_WEBHOOK_SIGNING_KEY
  expect(verifyMailgunSignature(sign("test-key"))).toBe(false)
  expect(verifyMailgunSignature(sign(""))).toBe(false)
})

test("sends the message to the domain's endpoint with basic auth", async () => {
  env.MAILGUN_REGION = "eu"
  const result = await sendRfqEmail({ ...email, html: "<p>Hello</p>", replyTo: "buyer@example.test" })
  expect(result.ok && result.mailgunMessageId).toContain("1@mg.example.test")

  const [{ path, auth, form }] = received
  expect(path).toBe("/v3/mg.example.test/messages")
  expect(auth).toBe(`Basic ${btoa("api:fake-key")}`)
  expect(Object.fromEntries(form)).toEqual({
    from: "Procora RFQ <noreply@mg.example.test>",
    to: email.to,
    subject: "RFQ",
    text: "Hello",
    html: "<p>Hello</p>",
    "h:Reply-To": "buyer@example.test",
    "o:tracking-opens": "yes",
  })
})

test("picks the endpoint from the region, and MAILGUN_API_BASE wins over it", async () => {
  await sendRfqEmail(email)
  env.MAILGUN_REGION = "us"
  await sendRfqEmail(email)
  env.MAILGUN_REGION = "eu"
  await sendRfqEmail(email)
  env.MAILGUN_API_BASE = "https://mailgun.example.test/"
  await sendRfqEmail(email)
  expect(hosts).toEqual([
    "https://api.mailgun.net",
    "https://api.mailgun.net",
    "https://api.eu.mailgun.net",
    "https://mailgun.example.test",
  ])
})

test("a 401 from the EU endpoint is reported once, without the key", async () => {
  env.MAILGUN_REGION = "eu"
  answer = () => new Response("Forbidden", { status: 401 })
  const result = await sendRfqEmail(email)
  expect(result.ok ? "" : result.error).toContain("authentication failed (401)")
  expect(JSON.stringify(result)).not.toContain("fake-key")
  expect(hosts).toEqual(["https://api.eu.mailgun.net"])
})

test("a 401 from the default US endpoint is retried once on the EU endpoint", async () => {
  const ok = answer
  answer = () => (received.length === 1 ? new Response("Forbidden", { status: 401 }) : ok())
  expect((await sendRfqEmail(email)).ok).toBe(true)
  expect(hosts).toEqual(["https://api.mailgun.net", "https://api.eu.mailgun.net"])

  received = []
  hosts = []
  answer = () => new Response("Forbidden", { status: 401 })
  expect((await sendRfqEmail(email)).ok).toBe(false)
  expect(hosts).toHaveLength(2)
})

test("other failures return Mailgun's message, and nothing is sent without settings", async () => {
  answer = () => Response.json({ message: "to parameter is not valid" }, { status: 400 })
  expect(await sendRfqEmail(email)).toEqual({ ok: false, error: "Mailgun API error 400: to parameter is not valid" })

  received = []
  delete env.MAILGUN_API_KEY
  expect((await sendRfqEmail(email)).ok).toBe(false)
  expect(received).toHaveLength(0)
})
