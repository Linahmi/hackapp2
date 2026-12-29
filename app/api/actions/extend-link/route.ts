import { z } from "zod";

import { AUDIT_EVENT_TYPES, extendResponseLink, getRfqMessageWithRequest, logAuditEvent } from "@/db/queries";
import { auth } from "@/lib/auth";

const EXTENSION_DAYS = 30;

const bodySchema = z.object({ rfqMessageId: z.uuid() });

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Makes the link in the original RFQ email valid for 30 more days. Sends no email. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return fail("Sign in to continue.", 401);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid request body", 400);

  const message = await getRfqMessageWithRequest(parsed.data.rfqMessageId);
  if (!message) return fail("RFQ not found", 404);
  const { id: requestId, status, userId } = message.campaign.request;
  if (userId !== session.user.id) return fail("Not authorized", 403);
  if (["APPROVED", "COMPLETED", "CANCELLED"].includes(status)) return fail("This request is closed.", 409);

  const expiresAt = new Date(Date.now() + EXTENSION_DAYS * 24 * 60 * 60 * 1000);
  if (!(await extendResponseLink(message.id, expiresAt))) {
    return fail("This link can no longer be extended. The supplier may have answered already.", 409);
  }

  await logAuditEvent({
    requestId,
    campaignId: message.campaignId,
    type: AUDIT_EVENT_TYPES.RESPONSE_LINK_EXTENDED,
    message: `Response link extended for ${message.supplier.name}`,
    metadata: { rfqMessageId: message.id, supplierId: message.supplierId, expiresAt: expiresAt.toISOString(), userId },
  });
  return Response.json({ expiresAt });
}
