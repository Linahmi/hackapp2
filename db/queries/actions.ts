/** Loads what the action ranking needs, and stores the user's feedback on it. */

import { and, desc, eq, inArray, isNull, ne, notExists, notInArray, sql } from "drizzle-orm";

import { UNANSWERED_STATUSES, type ActionSnapshot } from "@/lib/action-ranking";

import { db } from "../index";
import {
  AUDIT_EVENT_TYPES,
  approval,
  auditEvent,
  procurementRequest,
  quotation,
  rfqCampaign,
  rfqMessage,
  supplierResponseToken,
  supplierSelection,
} from "../procurement-schema";
import { policyDocument } from "./quotations";

// shortcut: only the 100 most recently changed requests and 100 oldest approvals are ranked, page them when a user has more open.
const LIMIT = 100;

const requestColumns = { id: true, status: true, structuredData: true, title: true } as const;
const withQuotationDetails = {
  documentExtraction: { columns: { extracted: true, reviewed: true } },
  supplier: { columns: { name: true, status: true } },
} as const;

/** Three queries, whatever the number of requests. */
export async function getActionSnapshot(userId: string): Promise<ActionSnapshot> {
  const [requests, selections, approvals] = await Promise.all([
    db.query.procurementRequest.findMany({
      where: and(
        eq(procurementRequest.userId, userId),
        notInArray(procurementRequest.status, ["APPROVED", "COMPLETED", "CANCELLED"]),
        // Requests without an RFQ have no next step here and must not use up the limit.
        inArray(procurementRequest.id, db.select({ id: rfqCampaign.requestId }).from(rfqCampaign)),
      ),
      orderBy: [desc(procurementRequest.updatedAt)],
      limit: LIMIT,
      columns: requestColumns,
      with: {
        campaigns: {
          columns: { id: true },
          with: {
            messages: {
              columns: { id: true, sentAt: true, status: true, subject: true, supplierEmail: true, supplierId: true },
              with: {
                responseTokens: { columns: { expiresAt: true, usedAt: true } },
                supplier: { columns: { name: true, status: true } },
              },
            },
            quotations: { columns: { ipAddress: false, userAgent: false }, with: withQuotationDetails },
          },
        },
      },
    }),
    db
      .select({ requestId: supplierSelection.requestId })
      .from(supplierSelection)
      .innerJoin(procurementRequest, eq(procurementRequest.id, supplierSelection.requestId))
      .where(and(eq(procurementRequest.userId, userId), ne(supplierSelection.status, "REJECTED"))),
    db.query.approval.findMany({
      where: and(
        eq(approval.approverId, userId),
        eq(approval.decision, "PENDING"),
        inArray(
          approval.selectionId,
          db.select({ id: supplierSelection.id }).from(supplierSelection).where(eq(supplierSelection.status, "PENDING_APPROVAL")),
        ),
      ),
      orderBy: (t, { asc }) => [asc(t.createdAt)],
      limit: LIMIT,
      columns: { id: true, createdAt: true },
      with: {
        selection: {
          columns: { id: true },
          with: {
            quotation: { columns: { ipAddress: false, userAgent: false }, with: withQuotationDetails },
            request: { columns: requestColumns },
          },
        },
      },
    }),
  ]);

  const selected = new Set(selections.map((s) => s.requestId));
  return {
    approvals: approvals.map(({ id, createdAt, selection }) => ({
      id,
      createdAt,
      quotation: { ...selection.quotation, document: policyDocument(selection.quotation) },
      request: selection.request,
    })),
    requests: requests.map(({ campaigns, ...request }) => ({
      ...request,
      hasActiveSelection: selected.has(request.id),
      messages: campaigns.flatMap((c) => c.messages),
      quotations: campaigns.flatMap((c) => c.quotations.map((q) => ({ ...q, document: policyDocument(q) }))),
    })),
  };
}

/** Which of these action keys this user already accepted or dismissed. */
export async function listActionFeedback(
  userId: string,
  type: typeof AUDIT_EVENT_TYPES.ACTION_ACCEPTED | typeof AUDIT_EVENT_TYPES.ACTION_DISMISSED,
  keys: string[],
): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const key = sql<string>`${auditEvent.metadata}->>'key'`;
  const rows = await db
    .select({ key })
    .from(auditEvent)
    .where(and(eq(auditEvent.type, type), sql`${auditEvent.metadata}->>'userId' = ${userId}`, inArray(key, keys)));
  return new Set(rows.map((row) => row.key));
}

/** The keys, in order, of the list this user was last shown. Undefined when nothing was logged yet. */
export async function getLastShownActions(userId: string): Promise<{ rankerVersion: string; keys: string[] } | undefined> {
  const [row] = await db
    .select({ metadata: auditEvent.metadata })
    .from(auditEvent)
    .where(and(eq(auditEvent.type, AUDIT_EVENT_TYPES.ACTIONS_SHOWN), sql`${auditEvent.metadata}->>'userId' = ${userId}`))
    .orderBy(desc(auditEvent.createdAt))
    .limit(1);
  if (!row) return undefined;
  const { rankerVersion, shown } = row.metadata as { rankerVersion: string; shown: { key: string }[] };
  return { rankerVersion, keys: shown.map((s) => s.key) };
}

export async function getRfqMessageWithRequest(id: string) {
  return db.query.rfqMessage.findFirst({
    where: eq(rfqMessage.id, id),
    columns: { id: true, campaignId: true, supplierId: true },
    with: {
      campaign: { columns: { id: true }, with: { request: { columns: { id: true, status: true, userId: true } } } },
      supplier: { columns: { name: true } },
    },
  });
}

/**
 * Extends the unused response link of a message nobody answered. Returns false when
 * nothing changed. The conditions are in the UPDATE, so a quotation that arrives
 * after the caller's checks still wins.
 */
export async function extendResponseLink(rfqMessageId: string, expiresAt: Date): Promise<boolean> {
  const rows = await db
    .update(supplierResponseToken)
    .set({ expiresAt })
    .where(
      and(
        eq(supplierResponseToken.rfqMessageId, rfqMessageId),
        isNull(supplierResponseToken.usedAt),
        inArray(
          supplierResponseToken.rfqMessageId,
          db.select({ id: rfqMessage.id }).from(rfqMessage).where(inArray(rfqMessage.status, UNANSWERED_STATUSES)),
        ),
        notExists(db.select({ id: quotation.id }).from(quotation).where(eq(quotation.rfqMessageId, rfqMessageId))),
      ),
    )
    .returning({ id: supplierResponseToken.id });
  return rows.length > 0;
}
