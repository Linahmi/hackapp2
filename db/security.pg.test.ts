/**
 * The limit and the audit seals on a real Postgres, because both depend on what it does with simultaneous writes.
 * Skipped without TEST_DATABASE_URL: an empty, local database with every migration applied. CI sets it.
 */
import { afterAll, beforeEach, expect, mock, spyOn, test } from "bun:test"
import { eq, sql } from "drizzle-orm"

import { connectLocalPostgres } from "../scripts/local-neon.mjs"

import { approval, auditEvent, auditSeal, procurementRequest, quotation, rateLimit, rfqCampaign, rfqMessage, supplier, supplierSelection } from "./procurement-schema"
import { user } from "./schema"

const url = process.env.TEST_DATABASE_URL
const real = url ? test : test.skip

const pool = url ? connectLocalPostgres(url) : null
mock.module("@/lib/env", () => ({ env: { BETTER_AUTH_SECRET: "test-secret", DATABASE_URL: url ?? "postgres://u:p@localhost/x" } }))

// The query makes this the real file: scripts/test-setup.mjs replaces the ordinary one.
const { secondsToWait } = (await import(`./queries/rate-limits.ts?${"real"}`)) as typeof import("./queries/rate-limits")
const { getAuditEventsAndSeals, logAuditEvent } = await import("./queries/audit")
const { decideApproval } = await import("./queries/approvals")
const { checkSeals } = await import("../lib/audit-seal")
const { db } = await import("./index")

const check = async () => {
  const { events, seals } = await getAuditEventsAndSeals()
  return checkSeals(events, seals).problems
}

beforeEach(async () => {
  if (url) await db.execute(sql`truncate audit_event, audit_seal, rate_limit, procurement_request, supplier, "user" cascade`)
})
afterAll(() => pool?.end())

real("fifty attempts at the same moment get exactly the allowed number through", async () => {
  const answers = await Promise.all(Array.from({ length: 50 }, () => secondsToWait("email", "ana")))
  expect(answers.filter((seconds) => seconds === 0)).toHaveLength(10)
  expect(answers.every((seconds) => seconds <= 3600)).toBe(true)
  expect(await secondsToWait("email", "ben")).toBe(0)
  expect(await secondsToWait("search", "ana")).toBe(0)
})

real("the allowance comes back when the time is over, and old counts are removed", async () => {
  for (let i = 0; i < 11; i++) await secondsToWait("email", "ana")
  await secondsToWait("email", "gone")
  expect(await secondsToWait("email", "ana")).toBeGreaterThan(3500)
  await db.update(rateLimit).set({ resetsAt: sql`now() - interval '1 second'` })
  expect(await secondsToWait("email", "ana")).toBe(0)
  const rows = await db.select().from(rateLimit)
  expect(rows).toHaveLength(1)
  expect(JSON.stringify(rows)).not.toContain("ana")
})

real("simultaneous events all get a number and a seal, and later changes show", async () => {
  const [{ id: requestId }] = await db.insert(procurementRequest).values({ title: "Desks", rawPrompt: "Desks" }).returning()
  const metadata = { z: 1, a: { long: "é", b: [1.5, null] }, 2: "x" }
  await Promise.all(Array.from({ length: 30 }, (_, i) => logAuditEvent({ type: "test", message: `Event ${i}`, metadata, requestId: i % 3 ? requestId : undefined })))
  expect(await db.select().from(auditSeal)).toHaveLength(30)
  expect(await check()).toEqual([])

  const [victim] = await db.select().from(auditEvent).where(eq(auditEvent.requestId, requestId))
  await db.update(auditEvent).set({ metadata: { ...metadata, z: 2 } }).where(eq(auditEvent.id, victim.id))
  expect(await check()).toEqual([expect.stringContaining("was changed")])
  await db.delete(auditEvent).where(eq(auditEvent.id, victim.id))
  expect(await check()).toEqual([expect.stringContaining("was deleted")])
})

real("the same event sent twice at the same moment is stored and sealed once", async () => {
  const id = crypto.randomUUID()
  await Promise.all([1, 2, 3].map(() => logAuditEvent({ id, type: "test", message: "Delivered", metadata: null })))
  expect(await db.select().from(auditEvent)).toHaveLength(1)
  expect(await check()).toEqual([])
})

real("before the migration, the app still works: events are stored and nothing is limited", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {})
  await db.execute(sql`alter table audit_seal rename to hidden_seal`)
  await db.execute(sql`alter table rate_limit rename to hidden_limit`)
  try {
    await logAuditEvent({ type: "test", message: "Before", metadata: null })
    for (let i = 0; i < 12; i++) expect(await secondsToWait("email", "ana")).toBe(0)
  } finally {
    await db.execute(sql`alter table hidden_seal rename to audit_seal`)
    await db.execute(sql`alter table hidden_limit rename to rate_limit`)
  }
  expect(await db.select().from(auditEvent)).toHaveLength(1)
  expect(warn).toHaveBeenCalledTimes(2)
  await logAuditEvent({ type: "test", message: "After", metadata: null })
  expect(await check()).toEqual([])
})

real("an approval is decided once: a rejection cannot be turned into an approval", async () => {
  await db.insert(user).values({ id: "boss", name: "Boss", email: "boss@example.com" })
  const [request] = await db.insert(procurementRequest).values({ title: "Desks", rawPrompt: "Desks" }).returning()
  const [acme] = await db.insert(supplier).values({ name: "Acme", domain: "acme.test" }).returning()
  const [campaign] = await db.insert(rfqCampaign).values({ requestId: request.id }).returning()
  const ids = { rfqCampaignId: campaign.id, supplierId: acme.id }
  const [message] = await db.insert(rfqMessage).values({ campaignId: campaign.id, supplierId: acme.id, supplierEmail: "a@acme.test", subject: "RFQ", body: "RFQ" }).returning()
  const [offer] = await db.insert(quotation).values({ ...ids, rfqMessageId: message.id, currency: "CHF", totalPrice: "10", unitPrice: "1", submittedBy: "A", confirmationAccepted: true }).returning()
  const [selection] = await db.insert(supplierSelection).values({ requestId: request.id, quotationId: offer.id, selectedBy: "boss", justification: "Cheapest", status: "PENDING_APPROVAL" }).returning()
  const [{ id }] = await db.insert(approval).values({ selectionId: selection.id, approverId: "boss" }).returning()

  const decisions = await Promise.all((["REJECTED", "APPROVED", "REJECTED", "APPROVED"] as const).map((d) => decideApproval(id, "boss", d, null)))
  const first = decisions.filter((d) => d !== null)
  expect(first).toHaveLength(1)
  expect(await decideApproval(id, "boss", "APPROVED", null)).toBeNull()
  const [stored] = await db.select().from(approval)
  expect(stored.decision).toBe(first[0].decision)
})
