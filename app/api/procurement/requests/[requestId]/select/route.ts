import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

import { auth } from "@/lib/auth";
import {
  AUDIT_EVENT_TYPES,
  createNotification,
  getCompanySettings,
  getRequestById,
  getRequiredApprovers,
  listApproversForOwner,
  listQuotationsForRequest,
  logAuditEvent,
  policyDocument,
} from "@/db/queries";
import { db } from "@/db";
import { approval, procurementRequest, quotation, rfqCampaign, supplierSelection } from "@/db/procurement-schema";
import { buildMailgunSender, sendRfqEmail } from "@/lib/mailgun";
import { env } from "@/lib/env";
import { evaluateAwardPolicy } from "@/lib/procurement-policy";

const bodySchema = z.object({
  quotationId: z.string().uuid({ error: "quotationId must be a valid UUID" }),
  justification: z
    .string()
    .trim()
    .min(20, "Justification must be at least 20 characters")
    .max(4000),
  // force=true allows replacing an existing selection (UI shows a confirmation first)
  force: z.boolean().optional().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ requestId: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }

  const { requestId } = await context.params;

  const requestRow = await getRequestById(requestId);
  if (!requestRow) {
    return Response.json({ error: "Request not found" }, { status: 404 });
  }
  // Without an owner, for example after their account was deleted, nobody may select.
  if (requestRow.userId !== session.user.id) {
    return Response.json({ error: "Not authorized" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid request body",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 },
    );
  }

  // Verify the quotation belongs to this request
  const quotationRow = await db.query.quotation.findFirst({
    where: eq(quotation.id, parsed.data.quotationId),
    with: { campaign: true, documentExtraction: true, supplier: true },
  });
  if (!quotationRow || quotationRow.campaign.requestId !== requestId) {
    return Response.json({ error: "Quotation not found for this request" }, { status: 404 });
  }

  const existing = await db.query.supplierSelection.findFirst({
    where: and(
      eq(supplierSelection.requestId, requestId),
      ne(supplierSelection.status, "REJECTED"),
    ),
    with: { quotation: { with: { supplier: true } } },
  });

  if (existing && !parsed.data.force) {
    return Response.json(
      {
        error: "A supplier has already been selected for this request",
        conflict: {
          selectionId: existing.id,
          supplierName: existing.quotation?.supplier?.name ?? "Unknown",
          selectedAt: existing.selectedAt,
          justification: existing.justification,
        },
      },
      { status: 409 },
    );
  }

  // Policy is checked before anything is written, so a refused award changes nothing.
  const received = await listQuotationsForRequest(requestId);
  const policy = evaluateAwardPolicy({
    document: policyDocument(quotationRow),
    quotation: quotationRow,
    quotesReceived: new Set(received.map((q) => q.supplierId)).size,
    request: requestRow.structuredData,
    supplier: quotationRow.supplier,
  });
  if (policy.blockedReason) {
    return Response.json({ error: policy.blockedReason, policy }, { status: 422 });
  }

  let requiredApprovers = await getRequiredApprovers(
    session.user.id,
    String(policy.assessedTotal),
    quotationRow.currency,
  );
  if (policy.requiresApproval && requiredApprovers.length === 0) {
    // Policy outranks personal thresholds: ask every configured approver.
    requiredApprovers = await listApproversForOwner(session.user.id);
    if (requiredApprovers.length === 0) {
      const onlyUnconfirmed = policy.escalations.every((e) => e.level < 3 || e.rule === "DOC-001");
      return Response.json(
        {
          error: onlyUnconfirmed
            ? `The attached document is not confirmed. Open "Check document" and confirm its values, then select the supplier again. If approval is still needed, add an approver in Settings.`
            : `This award needs approval from: ${policy.escalations[0].escalateTo}. Add an approver in Settings, then select the supplier again.`,
          policy,
        },
        { status: 422 },
      );
    }
  }

  const campaigns = await db.query.rfqCampaign.findMany({
    where: eq(rfqCampaign.requestId, requestId),
    with: { quotations: { columns: { id: true } } },
  });
  const otherIds = campaigns
    .flatMap((c) => c.quotations.map((q) => q.id))
    .filter((id) => id !== parsed.data.quotationId);

  const selectionId = crypto.randomUUID();
  const needsApproval = requiredApprovers.length > 0;

  // One batch is one transaction: a failure midway must not leave a half-made selection.
  const insertSelection = db.insert(supplierSelection).values({
    id: selectionId,
    requestId,
    quotationId: parsed.data.quotationId,
    selectedBy: session.user.id,
    justification: parsed.data.justification,
    status: needsApproval ? "PENDING_APPROVAL" : "APPROVED",
  });
  const writes = db.batch([
    // The old selection goes first: the database allows one active selection per request.
    ...(existing
      ? ([
          db
            .update(supplierSelection)
            .set({ status: "REJECTED" })
            .where(eq(supplierSelection.id, existing.id)),
          insertSelection,
        ] as const)
      : ([insertSelection] as const)),
    db
      .update(quotation)
      .set({ status: "SELECTED" })
      .where(eq(quotation.id, parsed.data.quotationId)),
    ...(otherIds.length > 0
      ? [
          db
            .update(quotation)
            .set({ status: "NOT_SELECTED" })
            .where(inArray(quotation.id, otherIds)),
        ]
      : []),
    ...(needsApproval
      ? [
          db
            .insert(approval)
            .values(requiredApprovers.map((a) => ({ selectionId, approverId: a.approverUserId }))),
        ]
      : []),
    db
      .update(procurementRequest)
      .set({ status: needsApproval ? "SUPPLIER_SELECTED" : "APPROVED" })
      .where(
        and(
          eq(procurementRequest.id, requestId),
          inArray(procurementRequest.status, [
            "DRAFT", "SEARCHING", "MATCHED", "READY", "SENT", "RFQ_SENT", "QUOTES_RECEIVED", "UNDER_REVIEW",
            "SUPPLIER_SELECTED",
            // A replaced selection must not leave the request approved
            "APPROVED",
          ]),
        ),
      ),
  ]);
  try {
    await writes;
  } catch (err) {
    const code = (err as { code?: string }).code ?? (err as { cause?: { code?: string } }).cause?.code;
    if (code !== "23505") throw err;
    return Response.json(
      { error: "Another supplier was selected for this request at the same moment. Reload the page to see it." },
      { status: 409 },
    );
  }

  await logAuditEvent({
    requestId,
    type: AUDIT_EVENT_TYPES.SUPPLIER_SELECTED,
    message: `Supplier selected: ${quotationRow.supplier.name}`,
    metadata: {
      quotationId: parsed.data.quotationId,
      selectionId,
      supplierId: quotationRow.supplierId,
      supplierName: quotationRow.supplier.name,
      superseded: parsed.data.force,
    },
  });

  if (!needsApproval) {
    await logAuditEvent({
      requestId,
      type: AUDIT_EVENT_TYPES.SELECTION_AUTO_APPROVED,
      message: "Selection auto-approved (no approval threshold exceeded)",
      metadata: { selectionId, policy },
    });

    return Response.json({ ok: true, selectionId, requiresApproval: false });
  }

  const companySettings = await getCompanySettings(session.user.id).catch(() => null);
  const buyerName = session.user.name ?? session.user.email ?? "A buyer";
  const fromName = [companySettings?.senderName, companySettings?.companyName]
    .filter(Boolean)
    .join(" — ") || buyerName;
  const emailFrom = buildMailgunSender(fromName);
  const formatAmount = (amount: number) =>
    `${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${quotationRow.currency}`;
  const assessedAmount = formatAmount(policy.assessedTotal);
  const typedTotal = Number(quotationRow.totalPrice);
  const differs = policy.assessedTotal !== typedTotal;
  const approvalsUrl = `${(env.NEXT_PUBLIC_APP_URL ?? env.BETTER_AUTH_URL).replace(/\/$/, "")}/approvals`;

  await Promise.all(
    requiredApprovers.flatMap((a) => [
      createNotification({
        userId: a.approverUserId,
        type: "APPROVAL_REQUESTED",
        payload: {
          selectionId,
          requestId,
          requestTitle: requestRow.title,
          supplierName: quotationRow.supplier.name,
          // The amount to approve; the notification list shows totalPrice.
          totalPrice: policy.assessedTotal.toFixed(2),
          ...(differs && { typedTotalPrice: quotationRow.totalPrice }),
          currency: quotationRow.currency,
          submittedBy: buyerName,
        },
      }).catch((err) => console.error("[notification] Failed to notify approver", err)),

      sendRfqEmail({
        from: emailFrom,
        replyTo: companySettings?.senderEmail ?? undefined,
        to: a.approverUser.email,
        subject: `Approval requested - ${quotationRow.supplier.name} (${assessedAmount})`,
        text: [
          `Hi ${a.approverUser.name},`,
          ``,
          `${buyerName} has selected ${quotationRow.supplier.name} for "${requestRow.title}" and requires your approval.`,
          ``,
          `Amount: ${assessedAmount}`,
          ...(differs ? [`The supplier typed ${formatAmount(typedTotal)}, but the attached document gives the higher amount above.`] : []),
          ``,
          `Policy checks:`,
          ...policy.escalations.map((e) => `- ${e.reason} (${e.rule}, ${e.escalateTo})`),
          ``,
          `Review and approve or reject this selection at:`,
          approvalsUrl,
          ``,
          `- ${fromName}`,
        ].join("\n"),
      }).then((result) => {
        if (!result.ok) console.error("[email] Failed to email approver:", result.error);
      }).catch((err) => console.error("[email] Failed to email approver", err)),
    ]),
  );

  await logAuditEvent({
    requestId,
    type: AUDIT_EVENT_TYPES.SELECTION_SUBMITTED_FOR_APPROVAL,
    message: `Selection submitted for approval to ${requiredApprovers.length} approver${requiredApprovers.length !== 1 ? "s" : ""}`,
    metadata: {
      selectionId,
      approverCount: requiredApprovers.length,
      approverIds: requiredApprovers.map((a) => a.approverUserId),
      policy,
    },
  });

  return Response.json({ ok: true, selectionId, requiresApproval: true, approverCount: requiredApprovers.length });
}
