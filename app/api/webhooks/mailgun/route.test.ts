import { createHmac } from "crypto"
import { beforeEach, expect, mock, test } from "bun:test"

import { AUDIT_EVENT_TYPES } from "@/db/procurement-schema"

const KEY = "test-signing-key"
let status = "QUEUED"
let known = true
const audit = mock(async (event: { type: string; metadata: { newStatus?: string } }) => event)
const lookup = mock(async (id: string) =>
  known ? { id, campaignId: "c", status, campaign: { requestId: "r" } } : undefined,
)
const advance = mock(async (_id: string, next: string, from: string[], extra?: { errorMessage?: string }) => {
  void extra
  if (!from.includes(status)) return false
  status = next
  return true
})
const syncCampaign = mock(async (id: string, next: string) => void [id, next])
// The real signature check runs; only the settings and the database are replaced.
mock.module("@/lib/env", () => ({ env: { MAILGUN_WEBHOOK_SIGNING_KEY: KEY } }))
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES,
  advanceMessageStatus: advance,
  deriveCampaignStatus: async () => "SENT",
  getMessageByMailgunId: lookup,
  logAuditEvent: audit,
  updateCampaignStatus: syncCampaign,
}))
const { POST } = await import("./route")

const sign = ({ key = KEY, timestamp = String(Math.floor(Date.now() / 1000)), token = "token" } = {}) => ({
  timestamp,
  token,
  signature: createHmac("sha256", key).update(timestamp + token).digest("hex"),
})

const post = (body: unknown) =>
  POST(new Request("http://localhost/", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }))

const eventData = (event: string, extra = {}) => ({ event, message: { headers: { "message-id": "x" } }, ...extra })

const after = async (start: string, event: string, severity?: string) => {
  status = start
  const response = await post({ signature: sign(), "event-data": eventData(event, { severity }) })
  expect(response.status).toBe(200)
  return status
}

beforeEach(() => {
  status = "QUEUED"
  known = true
  for (const m of [audit, lookup, advance, syncCampaign]) m.mockClear()
})

test("events move a message forward", async () => {
  expect(await after("QUEUED", "delivered")).toBe("DELIVERED")
  expect(await after("DELIVERED", "opened")).toBe("OPENED")
  expect(await after("QUEUED", "failed", "temporary")).toBe("FAILED")
  expect(await after("FAILED", "delivered")).toBe("DELIVERED")
  expect(await after("DELIVERED", "failed", "permanent")).toBe("FAILED")
  expect(await after("OPENED", "complained")).toBe("BOUNCED")
})

test("late events never move a message backwards", async () => {
  for (const event of ["delivered", "opened", "failed", "complained"]) {
    expect(await after("REPLIED", event)).toBe("REPLIED")
  }
  expect(await after("OPENED", "delivered")).toBe("OPENED")
  expect(await after("DELIVERED", "failed", "temporary")).toBe("DELIVERED")
  expect(await after("BOUNCED", "delivered")).toBe("BOUNCED")
  expect(audit.mock.calls.at(-1)?.[0].metadata.newStatus).toBe("BOUNCED")
})

test("refuses unsigned, wrongly signed and altered webhooks before touching the database", async () => {
  const good = sign()
  for (const signature of [
    undefined,
    sign({ key: "other-key" }),
    { ...good, timestamp: "1" },
    { ...good, token: "other" },
    { ...good, signature: "" },
  ]) {
    expect((await post({ signature, "event-data": eventData("delivered") })).status).toBe(403)
  }
  expect((await post("not json")).status).toBe(400)
  expect(lookup).not.toHaveBeenCalled()
  expect(status).toBe("QUEUED")
})

test("malformed bodies are refused, not crashed on", async () => {
  expect((await post("null")).status).toBe(403)
  expect((await post({ signature: { signature: "x" } })).status).toBe(403)
  expect(lookup).not.toHaveBeenCalled()
})

test("a database failure is not acknowledged, so Mailgun retries", async () => {
  const body = { signature: sign(), "event-data": eventData("delivered") }
  lookup.mockRejectedValueOnce(new Error("down"))
  expect((await post(body)).status).toBe(503)
  advance.mockRejectedValueOnce(new Error("down"))
  expect((await post(body)).status).toBe(503)
  expect((await post(body)).status).toBe(200)
  expect(status).toBe("DELIVERED")
})

// Records today's behaviour: the route checks neither the age nor the reuse of a signature.
test("a stale signature is still accepted", async () => {
  const signature = sign({ timestamp: "1700000000" })
  expect((await post({ signature, "event-data": eventData("delivered") })).status).toBe(200)
  expect(status).toBe("DELIVERED")
})

test("a replayed webhook changes no status but is audited again", async () => {
  const body = { signature: sign(), "event-data": eventData("delivered") }
  await post(body)
  status = "OPENED"
  expect((await post(body)).status).toBe(200)
  expect(status).toBe("OPENED")
  expect(audit).toHaveBeenCalledTimes(2)
})

test("each status event writes its audit type and syncs the campaign", async () => {
  for (const [event, type] of [
    ["delivered", AUDIT_EVENT_TYPES.MESSAGE_DELIVERED],
    ["opened", AUDIT_EVENT_TYPES.MESSAGE_OPENED],
    ["failed", AUDIT_EVENT_TYPES.MESSAGE_FAILED],
    ["complained", AUDIT_EVENT_TYPES.MESSAGE_BOUNCED],
  ]) {
    await after("QUEUED", event)
    expect(audit.mock.calls.at(-1)?.[0].type).toBe(type)
    expect(syncCampaign).toHaveBeenLastCalledWith("c", "SENT")
  }
})

test("a failure stores the reason Mailgun gives", async () => {
  await post({
    signature: sign(),
    "event-data": eventData("failed", { reason: "bounce", "delivery-status": { message: "No such mailbox" } }),
  })
  expect(advance.mock.calls[0][3]?.errorMessage).toBe("No such mailbox")
})

test("clicked, unsubscribed, stored and unknown events are only audited", async () => {
  for (const event of ["clicked", "unsubscribed", "stored", "accepted"]) {
    expect(await after("DELIVERED", event)).toBe("DELIVERED")
    expect(audit.mock.calls.at(-1)?.[0].type).toBe(AUDIT_EVENT_TYPES.WEBHOOK_RECEIVED)
  }
  expect(advance).not.toHaveBeenCalled()
})

test("acknowledges events it cannot match to a message", async () => {
  expect((await post({ signature: sign() })).status).toBe(200)
  expect((await post({ signature: sign(), "event-data": { event: "delivered" } })).status).toBe(200)
  known = false
  expect((await post({ signature: sign(), "event-data": eventData("delivered") })).status).toBe(200)
  expect(advance).not.toHaveBeenCalled()
  expect(audit).not.toHaveBeenCalled()
})
