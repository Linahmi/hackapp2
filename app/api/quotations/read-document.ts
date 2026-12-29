import { createHash, randomUUID } from "node:crypto";

import type { DocumentExtraction } from "@/db/procurement-schema";
import {
  AUDIT_EVENT_TYPES,
  createDocumentExtraction,
  getDocumentExtraction,
  getQuotationWithRequest,
  logAuditEvent,
  recordAiRun,
} from "@/db/queries";
import { newTrace } from "@/lib/ai-trace";
import { checkDocument } from "@/lib/quotation-checks";
import { extractQuotationDocument, QUOTATION_PROMPT_VERSION, readingAttempts } from "@/lib/quotation-extraction";
import { readAttachment } from "@/lib/storage";

export type QuotationRow = NonNullable<Awaited<ReturnType<typeof getQuotationWithRequest>>>;
type ReadResult = { ok: true; extraction: DocumentExtraction } | { ok: false; error: string; status: number };

const fail = (error: string, status: number): ReadResult => ({ ok: false, error, status });

/** Reads and stores the attached document once; later calls return the stored result. The caller checks access. */
export async function readQuotationDocument(row: QuotationRow): Promise<ReadResult> {
  const existing = await getDocumentExtraction(row.id);
  if (existing) return { ok: true, extraction: existing };
  if (!row.attachmentUrl) return fail("This quotation has no document.", 404);

  const file = await readAttachment(row.attachmentUrl);
  if (!file.ok) return fail(file.error, 422);

  // The stored extraction gets the id of its run.
  const id = randomUUID();
  const trace = newTrace();
  let result: Awaited<ReturnType<typeof extractQuotationDocument>>;
  try {
    result = await extractQuotationDocument({ data: file.data, mediaType: file.mediaType }, readingAttempts, trace);
  } catch {
    return fail("The document could not be read. Try again.", 502);
  } finally {
    const { request } = row.campaign;
    recordAiRun({ id, task: "document", userId: request.userId, requestId: request.id, quotationId: row.id, input: file.data, promptVersion: QUOTATION_PROMPT_VERSION, trace });
  }

  // shortcut: two reads started within the same seconds both pay for the model, a claim column would prevent it.
  const extraction = await createDocumentExtraction({
    id,
    evidence: { ...result.evidence, lines: result.lines },
    extracted: result.values,
    fileHash: createHash("sha256").update(file.data).digest("hex"),
    model: result.model,
    promptVersion: QUOTATION_PROMPT_VERSION,
    quotationId: row.id,
  });
  // Another read may have been stored first. Only the stored one is logged.
  if (extraction.id === id) {
    const checks = checkDocument({ document: extraction.extracted, lines: extraction.evidence.lines, quotation: row, request: row.campaign.request.structuredData });
    await logAuditEvent({
      requestId: row.campaign.request.id,
      campaignId: row.rfqCampaignId,
      type: AUDIT_EVENT_TYPES.QUOTATION_DOCUMENT_READ,
      message: `Document from ${row.supplier.name} read by AI, not confirmed yet`,
      metadata: {
        quotationId: row.id,
        model: extraction.model,
        promptVersion: extraction.promptVersion,
        conflicts: [...new Set(checks.map((check) => check.field))],
      },
    });
  }
  return { ok: true, extraction };
}

/** For after(): never throws. When it fails nothing is stored, and the buyer can still read the document by hand. */
export async function readSubmittedDocument(quotationId: string): Promise<void> {
  try {
    const row = await getQuotationWithRequest(quotationId);
    if (!row?.attachmentUrl) return;
    const result = await readQuotationDocument(row);
    if (!result.ok) console.error(`[quotation-document] ${quotationId} was not read: ${result.error}`);
  } catch (error) {
    // Not the error itself: a failed query carries its parameters, which hold text from the document.
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "unexpected error";
    console.error(`[quotation-document] ${quotationId} was not read: ${cause}`);
  }
}
