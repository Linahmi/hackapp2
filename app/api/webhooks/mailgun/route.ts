/**
 * POST /api/webhooks/mailgun
 *
 * Receives Mailgun delivery-event webhooks and updates the corresponding
 * RFQ message and campaign status in the database.
 *
 * Mailgun webhooks reference:
 * https://documentation.mailgun.com/docs/mailgun/user-manual/tracking-messages/
 *
 * Signature verification uses HMAC-SHA256 with the Mailgun webhook signing key
 * (Settings → Webhooks in the Mailgun dashboard). Set MAILGUN_WEBHOOK_SIGNING_KEY
 * in your environment. Without it, every webhook is refused.
 *
 * Event → MessageStatus mapping:
 *   delivered   → DELIVERED  (deliveredAt)
 *   opened      → OPENED     (openedAt)
 *   failed      → FAILED     (failedAt + errorMessage)
 *   complained  → BOUNCED    (failedAt + "Spam complaint received")
 *   clicked / unsubscribed / stored → audit-only, no status change
 */

import { createHash } from "crypto";

import {
  AUDIT_EVENT_TYPES,
  advanceMessageStatus,
  auditEventExists,
  deriveCampaignStatus,
  getMessageByMailgunId,
  logAuditEvent,
  updateCampaignStatus,
} from "@/db/queries";
import type { MessageStatus } from "@/db/procurement-schema";
import {
  verifyMailgunSignature,
  type MailgunWebhookPayload,
} from "@/lib/mailgun";
import { publicRoute } from "@/lib/route-guard";

// ─────────────────────────────────────────────────────────────
// Route
// ─────────────────────────────────────────────────────────────

/** Public: the proof is the signature. Not limited, because many real events can arrive together from a few addresses. */
export const POST = publicRoute(async (request) => {
  // ── Parse body ──────────────────────────────────────────────────────────────
  let body: MailgunWebhookPayload | null;
  try {
    body = (await request.json()) as MailgunWebhookPayload | null;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // ── Verify signature ────────────────────────────────────────────────────────
  if (!body?.signature || !verifyMailgunSignature(body.signature)) {
    return Response.json({ error: "Invalid Mailgun signature" }, { status: 403 });
  }

  const eventData = body["event-data"];

  // Mailgun occasionally sends test events without event-data — ack and ignore.
  if (!eventData) {
    return Response.json({ ok: true });
  }

  const event = eventData.event;
  const mailgunMessageId = eventData.message?.headers?.["message-id"] ?? null;

  if (!mailgunMessageId) {
    // Cannot correlate to a message — ack so Mailgun doesn't retry endlessly.
    console.warn(
      "[mailgun-webhook] Received event with no message-id in headers",
      { event },
    );
    return Response.json({ ok: true });
  }

  // ── Look up the RFQ message ─────────────────────────────────────────────────
  // The signature covers only the timestamp and this token, which Mailgun uses once.
  // A token that comes back is a repeat, or an old signature under a new event.
  const auditId = createHash("sha256").update(body.signature.token).digest("hex").slice(0, 32);
  let message: Awaited<ReturnType<typeof getMessageByMailgunId>>;
  try {
    if (await auditEventExists(auditId)) return Response.json({ ok: true });
    message = await getMessageByMailgunId(mailgunMessageId);
  } catch (err) {
    // Not acknowledged, so Mailgun sends the event again later.
    console.error("[mailgun-webhook] DB lookup failed", err);
    return Response.json({ error: "Temporary failure" }, { status: 503 });
  }

  if (!message) {
    // Not our message (test send, different app, duplicate webhook) — ack cleanly.
    return Response.json({ ok: true });
  }

  // ── Map event to status + timestamp fields ──────────────────────────────────

  type StatusUpdate = {
    status: MessageStatus;
    /** Mailgun events can arrive late or twice, so each only applies to earlier statuses. */
    from: MessageStatus[];
    extra?: Parameters<typeof advanceMessageStatus>[3];
  };

  const now = new Date();
  const inFlight: MessageStatus[] = ["PENDING", "QUEUED", "SENT"];
  let update: StatusUpdate | null = null;

  switch (event) {
    case "delivered":
      // "failed" also covers temporary failures, which can still be delivered later.
      update = { status: "DELIVERED", from: [...inFlight, "FAILED"], extra: { deliveredAt: now } };
      break;

    case "opened":
      update = { status: "OPENED", from: [...inFlight, "FAILED", "DELIVERED"], extra: { openedAt: now } };
      break;

    case "failed":
      update = {
        status: "FAILED",
        // A permanent failure can follow a delivery (delayed bounce); a temporary one cannot.
        from: eventData.severity === "temporary" ? inFlight : [...inFlight, "DELIVERED"],
        extra: {
          failedAt: now,
          errorMessage:
            eventData["delivery-status"]?.message ??
            eventData["delivery-status"]?.description ??
            eventData.reason ??
            `Delivery failed (Mailgun event: ${event})`,
        },
      };
      break;

    case "complained":
      update = {
        status: "BOUNCED",
        from: [...inFlight, "FAILED", "DELIVERED", "OPENED"],
        extra: {
          failedAt: now,
          errorMessage: "Spam complaint received",
        },
      };
      break;

    case "clicked":
    case "unsubscribed":
    case "stored":
    default:
      // No status change for these events — record in audit trail and ack.
      await logAuditEvent({
        id: auditId,
        requestId: message.campaign.requestId,
        campaignId: message.campaignId,
        type: AUDIT_EVENT_TYPES.WEBHOOK_RECEIVED,
        message: `Mailgun event "${event}" for ${message.supplierEmail}`,
        metadata: {
          event,
          mailgunMessageId,
          supplierId: message.supplierId,
          supplierEmail: message.supplierEmail,
        },
      });
      return Response.json({ ok: true });
  }

  // ── Apply the message status update ────────────────────────────────────────
  let applied = false;
  try {
    applied = await advanceMessageStatus(message.id, update.status, update.from, update.extra);
  } catch (err) {
    // Not acknowledged, so Mailgun sends the event again; applying one twice is harmless.
    console.error("[mailgun-webhook] Failed to update message status", err);
    return Response.json({ error: "Temporary failure" }, { status: 503 });
  }

  // ── Derive and sync campaign status ────────────────────────────────────────
  try {
    const campaignStatus = await deriveCampaignStatus(message.campaignId);
    await updateCampaignStatus(message.campaignId, campaignStatus);
  } catch (err) {
    console.error("[mailgun-webhook] Failed to update campaign status", err);
    // Non-fatal — continue to log the audit event
  }

  // ── Audit event ─────────────────────────────────────────────────────────────
  const auditTypeMap: Record<string, string> = {
    delivered: AUDIT_EVENT_TYPES.MESSAGE_DELIVERED,
    opened: AUDIT_EVENT_TYPES.MESSAGE_OPENED,
    failed: AUDIT_EVENT_TYPES.MESSAGE_FAILED,
    complained: AUDIT_EVENT_TYPES.MESSAGE_BOUNCED,
  };

  await logAuditEvent({
    id: auditId,
    requestId: message.campaign.requestId,
    campaignId: message.campaignId,
    type: auditTypeMap[event] ?? AUDIT_EVENT_TYPES.WEBHOOK_RECEIVED,
    message: `Mailgun "${event}" for ${message.supplierEmail}`,
    metadata: {
      event,
      mailgunMessageId,
      supplierId: message.supplierId,
      supplierEmail: message.supplierEmail,
      newStatus: applied ? update.status : message.status,
    },
  });

  return Response.json({ ok: true });
});
