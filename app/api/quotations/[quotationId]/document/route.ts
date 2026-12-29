import { createHash } from "node:crypto";
import { z } from "zod";

import type { DocumentExtraction } from "@/db/procurement-schema";
import {
  AUDIT_EVENT_TYPES,
  createDocumentExtraction,
  getDocumentExtraction,
  getQuotationWithRequest,
  isApproverForRequest,
  isQuotationSelected,
  logAuditEvent,
  reviewDocumentExtraction,
} from "@/db/queries";
import { auth } from "@/lib/auth";
import { checkDocument, documentFields, documentValuesSchema } from "@/lib/quotation-checks";
import { extractQuotationDocument, QUOTATION_PROMPT_VERSION } from "@/lib/quotation-extraction";
import { readAttachment } from "@/lib/storage";

type Context = { params: Promise<{ quotationId: string }> };
type QuotationRow = NonNullable<Awaited<ReturnType<typeof getQuotationWithRequest>>>;

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Loads the quotation if the caller owns its request or has to approve it. */
async function authorize(request: Request, context: Context) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return fail("Sign in to continue.", 401);

  const { quotationId } = await context.params;
  const row = z.uuid().safeParse(quotationId).success ? await getQuotationWithRequest(quotationId) : undefined;
  if (!row) return fail("Quotation not found", 404);

  const { id: requestId, userId } = row.campaign.request;
  const isOwner = userId === session.user.id;
  if (!isOwner && !(await isApproverForRequest(session.user.id, requestId))) {
    return fail("Not authorized", 403);
  }
  return { isOwner, row, userId: session.user.id };
}

function respond(extraction: DocumentExtraction, row: QuotationRow, canReview: boolean) {
  const values = extraction.reviewed ?? extraction.extracted;
  return Response.json({
    canReview,
    checks: checkDocument({ document: values, quotation: row, request: row.campaign.request.structuredData }),
    evidence: extraction.evidence,
    reviewedAt: extraction.reviewedAt,
    values,
  });
}

/** Reads the attached document once; later calls return the stored result. */
export async function POST(request: Request, context: Context) {
  const access = await authorize(request, context);
  if (access instanceof Response) return access;
  const { isOwner, row } = access;

  const existing = await getDocumentExtraction(row.id);
  if (existing) return respond(existing, row, isOwner && !(await isQuotationSelected(row.id)));
  if (!isOwner) return fail("The buyer has not checked this document yet.", 403);
  if (!row.attachmentUrl) return fail("This quotation has no document.", 404);

  const file = await readAttachment(row.attachmentUrl);
  if (!file.ok) return fail(file.error, 422);

  let result: Awaited<ReturnType<typeof extractQuotationDocument>>;
  try {
    result = await extractQuotationDocument({ data: file.data, mediaType: file.mediaType });
  } catch {
    return fail("The document could not be read. Try again.", 502);
  }

  const saved = await createDocumentExtraction({
    evidence: result.evidence,
    extracted: result.values,
    fileHash: createHash("sha256").update(file.data).digest("hex"),
    model: result.model,
    promptVersion: QUOTATION_PROMPT_VERSION,
    quotationId: row.id,
  });
  // The quotation may have been selected while the model was reading.
  return respond(saved, row, !(await isQuotationSelected(row.id)));
}

/** Saves the values the buyer confirmed. The supplier's own quotation is never changed. */
export async function PUT(request: Request, context: Context) {
  const access = await authorize(request, context);
  if (access instanceof Response) return access;
  const { isOwner, row, userId } = access;
  if (!isOwner) return fail("Only the buyer can confirm these values.", 403);

  const parsed = documentValuesSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "), 400);

  const saved = await reviewDocumentExtraction(row.id, parsed.data, userId);
  if (!saved) {
    return (await isQuotationSelected(row.id))
      ? fail("This quotation is already selected, so its document values can no longer be changed.", 409)
      : fail("Read the document before confirming its values.", 409);
  }

  await logAuditEvent({
    requestId: row.campaign.request.id,
    campaignId: row.rfqCampaignId,
    type: AUDIT_EVENT_TYPES.QUOTATION_DOCUMENT_REVIEWED,
    message: `Document values confirmed for ${row.supplier.name}`,
    metadata: {
      quotationId: row.id,
      corrections: documentFields
        .filter((field) => saved.extracted[field] !== parsed.data[field])
        .map((field) => ({ field, extracted: saved.extracted[field], corrected: parsed.data[field] })),
    },
  });
  return respond(saved, row, true);
}
