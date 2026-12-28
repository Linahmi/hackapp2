import { beforeEach, expect, mock, test } from "bun:test"

let status = "QUEUED"
const audit = mock(async (event: { metadata: { newStatus?: string } }) => event)
mock.module("@/lib/mailgun", () => ({ verifyMailgunSignature: () => true }))
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: {},
  advanceMessageStatus: async (_id: string, next: string, from: string[]) => {
    if (!from.includes(status)) return false
    status = next
    return true
  },
  deriveCampaignStatus: async () => "SENT",
  getMessageByMailgunId: async () => ({ id: "m", campaignId: "c", status, campaign: { requestId: "r" } }),
  logAuditEvent: audit,
  updateCampaignStatus: async () => {},
}))
const { POST } = await import("./route")

const after = async (start: string, event: string, severity?: string) => {
  status = start
  const response = await POST(
    new Request("http://localhost/", {
      method: "POST",
      body: JSON.stringify({ signature: {}, "event-data": { event, severity, message: { headers: { "message-id": "x" } } } }),
    }),
  )
  expect(response.status).toBe(200)
  return status
}

beforeEach(() => {
  audit.mockClear()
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
