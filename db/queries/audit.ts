/**
 * AuditEvent query helpers.
 *
 * The audit log is append-only. These helpers make it easy to write
 * structured events throughout the procurement workflow.
 *
 * Usage pattern:
 *   import { logAuditEvent, AUDIT_EVENT_TYPES } from "@/db/queries"
 *
 *   await logAuditEvent({
 *     requestId: req.id,
 *     type: AUDIT_EVENT_TYPES.SEARCH_COMPLETED,
 *     message: `Found ${results.length} suppliers`,
 *     metadata: { count: results.length, queryUsed },
 *   })
 */

import { randomUUID } from "node:crypto";

import { asc, desc, eq, sql } from "drizzle-orm";

import { sealOf } from "@/lib/audit-seal";

import { db } from "../index";
import {
  AUDIT_EVENT_TYPES,
  auditEvent,
  auditSeal,
  type AuditEventType,
  type NewAuditEvent,
} from "../procurement-schema";
import { isMissingTable } from "./errors";

export { AUDIT_EVENT_TYPES };
export type { AuditEventType };

type LogAuditEventInput = Pick<
  NewAuditEvent,
  "type" | "message" | "metadata"
> & {
  /** Set it when the same event can arrive twice: only the first one is stored. */
  id?: string;
  requestId?: string;
  campaignId?: string;
};

let warned = false;

/**
 * Stores the event with the next number of its request, in one transaction, then seals it.
 * The lock makes events of one request take their numbers one after the other, so a gap always means a removed seal.
 */
async function insertSealed(event: NewAuditEvent & { id: string }) {
  const scope = event.requestId ?? "none";
  const insertEvent = db.insert(auditEvent).values(event).onConflictDoNothing().returning();
  try {
    const [, rows, sealed] = await db.batch([
      db.execute(sql`select pg_advisory_xact_lock(hashtext(${`audit_seal:${scope}`}))`),
      insertEvent,
      db.execute(sql`
        insert into ${auditSeal} (event_id, scope, position)
        select ${event.id}::uuid, ${scope}::text, coalesce(max(position), 0) + 1 from ${auditSeal} where scope = ${scope}::text
        on conflict (event_id) do nothing
        returning position`),
    ]);
    // Empty when the same event was stored before.
    if (!rows[0] || !sealed.rows[0]) return;
    const position = Number(sealed.rows[0].position);
    await db.update(auditSeal).set({ seal: sealOf(rows[0], scope, position) }).where(eq(auditSeal.eventId, event.id));
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    // Before migration 0006: the event is stored as before, without a seal.
    if (!warned) console.warn("[audit] Table audit_seal does not exist, so events are not sealed. Apply migration 0006.");
    warned = true;
    await insertEvent;
  }
}

/**
 * Append a new audit event. Never throws — audit failures should not
 * interrupt the main workflow. Logs to console.error on failure instead.
 */
export async function logAuditEvent(input: LogAuditEventInput): Promise<void> {
  try {
    await insertSealed({
      id: input.id ?? randomUUID(),
      type: input.type,
      message: input.message,
      metadata: input.metadata ?? null,
      requestId: input.requestId ?? null,
      campaignId: input.campaignId ?? null,
    });
  } catch (err) {
    // Audit log failure must never crash the calling workflow
    console.error("[audit] Failed to write audit event", input.type, err);
  }
}

export async function auditEventExists(id: string) {
  const [row] = await db.select({ id: auditEvent.id }).from(auditEvent).where(eq(auditEvent.id, id));
  return !!row;
}

/** Everything scripts/check-audit.ts compares. Reads only. */
export async function getAuditEventsAndSeals() {
  const [events, seals] = await db.batch([db.select().from(auditEvent), db.select().from(auditSeal)]);
  return { events, seals };
}

/**
 * Fetch the full audit trail for a procurement request, oldest-first.
 * Used in the UI to render the phase timeline.
 */
export async function getAuditTrailForRequest(requestId: string) {
  return db.query.auditEvent.findMany({
    where: eq(auditEvent.requestId, requestId),
    orderBy: [asc(auditEvent.createdAt)],
  });
}

/**
 * Fetch audit events for a specific campaign (e.g. delivery receipts).
 */
export async function getAuditTrailForCampaign(campaignId: string) {
  return db.query.auditEvent.findMany({
    where: eq(auditEvent.campaignId, campaignId),
    orderBy: [desc(auditEvent.createdAt)],
  });
}
