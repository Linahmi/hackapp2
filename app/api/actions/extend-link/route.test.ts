import { beforeEach, expect, mock, test } from "bun:test"

const rfqMessageId = "11111111-1111-4111-8111-111111111111"
let user: string | null
let status: string
let owner: string | null
let updated: boolean
const extend = mock<(id: string, expiresAt: Date) => Promise<boolean>>(async () => updated)
const audit = mock<(event: object) => Promise<void>>(async () => {})

mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => user && { user: { id: user } } } } }))
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: { RESPONSE_LINK_EXTENDED: "extended" },
  extendResponseLink: extend,
  getRfqMessageWithRequest: async (id: string) =>
    id === rfqMessageId ? { id, campaignId: "c1", supplierId: "s1", supplier: { name: "Acme" }, campaign: { request: { id: "r1", status, userId: owner } } } : undefined,
  logAuditEvent: audit,
}))
const { POST } = await import("./route")
const send = (body: unknown = { rfqMessageId }) => POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }))

beforeEach(() => {
  user = owner = "owner"
  status = "RFQ_SENT"
  updated = true
  extend.mockClear()
  audit.mockClear()
})

test("only the request owner can extend a link", async () => {
  user = null
  expect((await send()).status).toBe(401)
  user = "stranger"
  expect((await send()).status).toBe(403)
  owner = null
  expect((await send()).status).toBe(403)
  user = owner = "owner"
  expect((await send({ rfqMessageId: "1" })).status).toBe(400)
  expect((await send({ rfqMessageId: "22222222-2222-4222-8222-222222222222" })).status).toBe(404)
  status = "CANCELLED"
  expect((await send()).status).toBe(409)
  expect(extend).not.toHaveBeenCalled()
})

test("the link gets 30 days from now and the change is recorded", async () => {
  expect((await send()).status).toBe(200)
  const [id, expiresAt] = extend.mock.calls[0]
  expect(id).toBe(rfqMessageId)
  expect(Math.abs(expiresAt.getTime() - Date.now() - 30 * 86_400_000)).toBeLessThan(5000)
  expect(audit.mock.calls[0][0]).toMatchObject({ type: "extended", requestId: "r1", campaignId: "c1", metadata: { rfqMessageId } })
})

test("a supplier who answered in the meantime wins, and nothing is recorded", async () => {
  updated = false
  expect((await send()).status).toBe(409)
  expect(audit).not.toHaveBeenCalled()
})
