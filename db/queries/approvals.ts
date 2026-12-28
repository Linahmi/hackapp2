import { and, eq, inArray } from "drizzle-orm";

import { db } from "../index";
import {
  AUDIT_EVENT_TYPES,
  approval,
  auditEvent,
  supplierSelection,
  type Approval,
  type ApprovalDecision,
} from "../procurement-schema";
import type { PolicyEvaluation } from "@/lib/procurement-policy";

export type { Approval, ApprovalDecision };

export type ApprovalWithContext = Approval & {
  /** Policy result recorded when the selection was submitted. */
  policy: PolicyEvaluation | null;
  selection: {
    id: string;
    justification: string;
    status: string;
    requestId: string;
    quotationId: string;
    selectedAt: Date;
    request?: { id: string; title: string } | null;
    quotation?: {
      totalPrice: string;
      currency: string;
      supplier?: { name: string } | null;
    } | null;
  };
};

// Replacing or rejecting a selection leaves its other approvals PENDING, so an
// approval is only actionable while its selection is still awaiting approval.
function actionableApprovals(approverId: string) {
  return and(
    eq(approval.approverId, approverId),
    eq(approval.decision, "PENDING"),
    inArray(
      approval.selectionId,
      db
        .select({ id: supplierSelection.id })
        .from(supplierSelection)
        .where(eq(supplierSelection.status, "PENDING_APPROVAL")),
    ),
  );
}

export async function createApprovals(
  selectionId: string,
  approverUserIds: string[],
): Promise<Approval[]> {
  if (approverUserIds.length === 0) return [];
  const rows = await db
    .insert(approval)
    .values(approverUserIds.map((approverId) => ({ selectionId, approverId })))
    .returning();
  return rows;
}

export async function listPendingApprovalsForApprover(
  approverId: string,
): Promise<ApprovalWithContext[]> {
  const rows = await db.query.approval.findMany({
    where: actionableApprovals(approverId),
    orderBy: (t, { desc }) => desc(t.createdAt),
    with: {
      selection: {
        with: {
          request: { columns: { id: true, title: true } },
          quotation: {
            with: { supplier: { columns: { name: true } } },
            columns: { totalPrice: true, currency: true },
          },
        },
      },
    },
  });
  if (rows.length === 0) return [];

  const events = await db.query.auditEvent.findMany({
    where: and(
      eq(auditEvent.type, AUDIT_EVENT_TYPES.SELECTION_SUBMITTED_FOR_APPROVAL),
      inArray(auditEvent.requestId, rows.map((row) => row.selection.requestId)),
    ),
    columns: { metadata: true },
  });
  const policies = new Map(
    events.map(({ metadata }) => {
      const m = metadata as { policy?: PolicyEvaluation; selectionId?: string } | null;
      return [m?.selectionId, m?.policy];
    }),
  );
  return rows.map((row) => ({
    ...row,
    policy: policies.get(row.selectionId) ?? null,
  })) as unknown as ApprovalWithContext[];
}

/** True if the user was asked to approve any selection made for this request. */
export async function isApproverForRequest(userId: string, requestId: string) {
  const row = await db.query.approval.findFirst({
    where: and(
      eq(approval.approverId, userId),
      inArray(
        approval.selectionId,
        db
          .select({ id: supplierSelection.id })
          .from(supplierSelection)
          .where(eq(supplierSelection.requestId, requestId)),
      ),
    ),
    columns: { id: true },
  });
  return !!row;
}

export async function getApprovalById(id: string) {
  const row = await db.query.approval.findFirst({
    where: eq(approval.id, id),
    with: { selection: { columns: { status: true } } },
  });
  return row ?? null;
}

export async function listApprovalsForSelection(selectionId: string) {
  return db.query.approval.findMany({
    where: eq(approval.selectionId, selectionId),
    orderBy: (t, { asc }) => [asc(t.createdAt)],
    with: {
      approver: {
        columns: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
}

export async function decideApproval(
  id: string,
  approverId: string,
  decision: Exclude<ApprovalDecision, "PENDING">,
  comment: string | null,
): Promise<Approval> {
  const [row] = await db
    .update(approval)
    .set({ decision, comment, decidedAt: new Date() })
    .where(and(eq(approval.id, id), eq(approval.approverId, approverId)))
    .returning();
  if (!row) throw new Error("Approval not found or not authorized");
  return row;
}

/**
 * After an approver decides, check if the selection should be resolved.
 * - Any REJECTED → selection = REJECTED
 * - All APPROVED  → selection = APPROVED
 * - Else          → still PENDING_APPROVAL
 * A selection that is already resolved or replaced is never changed.
 */
export async function resolveSelectionStatus(selectionId: string): Promise<void> {
  const stillPending = and(
    eq(supplierSelection.id, selectionId),
    eq(supplierSelection.status, "PENDING_APPROVAL"),
  );
  const all = await db.query.approval.findMany({
    where: eq(approval.selectionId, selectionId),
  });

  if (all.some((a) => a.decision === "REJECTED")) {
    await db
      .update(supplierSelection)
      .set({ status: "REJECTED" })
      .where(stillPending);
    return;
  }

  if (all.every((a) => a.decision === "APPROVED")) {
    await db
      .update(supplierSelection)
      .set({ status: "APPROVED" })
      .where(stillPending);
  }
}

export async function countPendingApprovalsForApprover(approverId: string): Promise<number> {
  const rows = await db.query.approval.findMany({
    where: actionableApprovals(approverId),
    columns: { id: true },
  });
  return rows.length;
}
