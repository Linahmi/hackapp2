import { and, eq, exists, inArray, ne, sql } from "drizzle-orm";

import { summariseSupplier, type SupplierKnowledge, type SupplierRecord } from "@/lib/supplier-knowledge";

import { db } from "../index";
import {
  documentExtraction,
  procurementRequest,
  quotation,
  rfqCampaign,
  rfqMessage,
  supplier,
  supplierSelection,
} from "../procurement-schema";

/**
 * Knowledge from this user's own requests only. Suppliers without records are left out.
 * One query. A message has at most one quotation and one extraction, so no join repeats a message.
 */
export async function getSupplierKnowledge(userId: string, supplierIds: string[]): Promise<SupplierKnowledge[]> {
  if (supplierIds.length === 0) return [];
  // The selection decides, not quotation.status, which stays SELECTED after an approver rejects.
  const selection = db
    .select({ id: supplierSelection.id })
    .from(supplierSelection)
    .where(and(eq(supplierSelection.quotationId, quotation.id), ne(supplierSelection.status, "REJECTED")));

  const rows = await db
    .select({
      supplierId: rfqMessage.supplierId,
      name: supplier.name,
      sentAt: rfqMessage.sentAt,
      status: rfqMessage.status,
      quotation: {
        currency: quotation.currency,
        leadTimeDays: quotation.leadTimeDays,
        moq: quotation.moq,
        submittedAt: quotation.submittedAt,
        totalPrice: quotation.totalPrice,
        unitPrice: quotation.unitPrice,
      },
      reviewed: documentExtraction.reviewed,
      selected: sql<boolean>`${exists(selection)}`,
    })
    .from(rfqMessage)
    .innerJoin(rfqCampaign, eq(rfqCampaign.id, rfqMessage.campaignId))
    .innerJoin(procurementRequest, eq(procurementRequest.id, rfqCampaign.requestId))
    .innerJoin(supplier, eq(supplier.id, rfqMessage.supplierId))
    .leftJoin(quotation, eq(quotation.rfqMessageId, rfqMessage.id))
    .leftJoin(documentExtraction, eq(documentExtraction.quotationId, quotation.id))
    .where(and(eq(procurementRequest.userId, userId), inArray(rfqMessage.supplierId, supplierIds)));

  const bySupplier = new Map<string, SupplierRecord[]>();
  for (const { quotation: offer, reviewed, selected, ...message } of rows) {
    const record = { ...message, quotation: offer && { ...offer, reviewed, selected } };
    bySupplier.set(message.supplierId, [...(bySupplier.get(message.supplierId) ?? []), record]);
  }
  return [...bySupplier.values()].flatMap((records) => summariseSupplier(records) ?? []);
}
