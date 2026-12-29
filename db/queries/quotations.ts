import { and, desc, eq, gt, isNull, ne, notExists } from "drizzle-orm";

import { db } from "../index";
import {
  documentExtraction,
  quotation,
  supplierResponseToken,
  supplierSelection,
  type DocumentExtraction,
  type NewDocumentExtraction,
  type NewQuotation,
  type NewSupplierResponseToken,
  type QuotationStatus,
} from "../procurement-schema";
import type { PolicyDocument } from "@/lib/procurement-policy";
import type { DocumentValues } from "@/lib/quotation-checks";

export async function createSupplierResponseToken(
  data: Pick<NewSupplierResponseToken, "rfqMessageId" | "tokenHash" | "expiresAt">,
) {
  const [row] = await db
    .insert(supplierResponseToken)
    .values({
      rfqMessageId: data.rfqMessageId,
      tokenHash: data.tokenHash,
      expiresAt: data.expiresAt,
    })
    .returning();
  if (!row) throw new Error("Failed to create supplier response token");
  return row;
}

export async function getSupplierResponseTokenByHash(tokenHash: string) {
  return db.query.supplierResponseToken.findFirst({
    where: eq(supplierResponseToken.tokenHash, tokenHash),
    with: {
      rfqMessage: {
        with: {
          supplier: true,
          campaign: {
            with: {
              request: {
                with: {
                  user: true,
                },
              },
            },
          },
          quotations: true,
        },
      },
    },
  });
}

export async function getActiveSupplierResponseTokenByHash(tokenHash: string) {
  return db.query.supplierResponseToken.findFirst({
    where: and(
      eq(supplierResponseToken.tokenHash, tokenHash),
      isNull(supplierResponseToken.usedAt),
      gt(supplierResponseToken.expiresAt, new Date()),
    ),
    with: {
      rfqMessage: {
        with: {
          supplier: true,
          campaign: {
            with: {
              request: {
                with: {
                  user: true,
                },
              },
            },
          },
          quotations: true,
        },
      },
    },
  });
}

export async function markSupplierResponseTokenUsed(id: string, usedAt = new Date()) {
  const [row] = await db
    .update(supplierResponseToken)
    .set({ usedAt })
    .where(eq(supplierResponseToken.id, id))
    .returning();
  if (!row) throw new Error(`Supplier response token ${id} not found`);
  return row;
}

export async function createQuotation(
  data: Omit<NewQuotation, "id" | "submittedAt" | "status"> & {
    status?: QuotationStatus;
    submittedAt?: Date;
  },
) {
  const [row] = await db
    .insert(quotation)
    .values({
      ...data,
      status: data.status ?? "SUBMITTED",
      submittedAt: data.submittedAt ?? new Date(),
    })
    .returning();
  if (!row) throw new Error("Failed to create quotation");
  return row;
}

export async function getQuotationByMessageId(rfqMessageId: string) {
  return db.query.quotation.findFirst({
    where: eq(quotation.rfqMessageId, rfqMessageId),
    with: {
      supplier: true,
      rfqMessage: true,
      campaign: true,
    },
  });
}

export async function listQuotationsForRequest(requestId: string) {
  const campaigns = await db.query.rfqCampaign.findMany({
    where: (campaign, { eq }) => eq(campaign.requestId, requestId),
    with: {
      quotations: {
        with: {
          supplier: true,
          rfqMessage: true,
          campaign: true,
          documentExtraction: true,
        },
        orderBy: (q, { desc }) => [desc(q.submittedAt)],
      },
    },
    orderBy: (campaign, { desc }) => [desc(campaign.createdAt)],
  });

  return campaigns.flatMap((campaign) => campaign.quotations);
}

export async function listQuotationsForCampaign(rfqCampaignId: string) {
  return db.query.quotation.findMany({
    where: eq(quotation.rfqCampaignId, rfqCampaignId),
    with: {
      supplier: true,
      rfqMessage: true,
      campaign: true,
    },
    orderBy: [desc(quotation.submittedAt)],
  });
}

export async function getQuotationWithRequest(id: string) {
  return db.query.quotation.findFirst({
    where: eq(quotation.id, id),
    with: { supplier: true, campaign: { with: { request: true } } },
  });
}

export async function getDocumentExtraction(quotationId: string) {
  return db.query.documentExtraction.findFirst({
    where: eq(documentExtraction.quotationId, quotationId),
  });
}

/** One extraction per quotation: if two calls race, both get the row saved first. */
export async function createDocumentExtraction(data: NewDocumentExtraction) {
  await db.insert(documentExtraction).values(data).onConflictDoNothing();
  const row = await getDocumentExtraction(data.quotationId);
  if (!row) throw new Error("Failed to save document extraction");
  return row;
}

/** The document part of a policy check, for a quotation loaded with its documentExtraction. */
export function policyDocument(row: {
  attachmentUrl: string | null;
  documentExtraction?: Pick<DocumentExtraction, "extracted" | "reviewed"> | null;
}): PolicyDocument {
  return {
    attached: !!row.attachmentUrl,
    extracted: row.documentExtraction?.extracted ?? null,
    reviewed: row.documentExtraction?.reviewed ?? null,
  };
}

// The selection decides, not quotation.status, which stays SELECTED after an approver rejects.
const activeSelection = (quotationId: string) =>
  db
    .select({ id: supplierSelection.id })
    .from(supplierSelection)
    .where(and(eq(supplierSelection.quotationId, quotationId), ne(supplierSelection.status, "REJECTED")));

export async function isQuotationSelected(quotationId: string) {
  return (await activeSelection(quotationId).limit(1)).length > 0;
}

/** Saves nothing once the quotation is selected: approval was decided on the values known then. */
export async function reviewDocumentExtraction(quotationId: string, reviewed: DocumentValues, reviewedBy: string) {
  const [row] = await db
    .update(documentExtraction)
    .set({ reviewed, reviewedAt: new Date(), reviewedBy })
    .where(and(eq(documentExtraction.quotationId, quotationId), notExists(activeSelection(quotationId))))
    .returning();
  return row;
}
