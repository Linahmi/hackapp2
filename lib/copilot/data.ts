/** The copilot's data, read from the database. Reads only. */
import { and, desc, eq, notInArray } from "drizzle-orm"

import { db } from "@/db"
import { procurementRequest, rfqCampaign, rfqMessage, supplier } from "@/db/procurement-schema"
import {
  AUDIT_EVENT_TYPES,
  getActionSnapshot,
  getLatestSelectionForRequest,
  getSupplierKnowledge,
  isApproverForRequest,
  listActionFeedback,
  policyDocument,
} from "@/db/queries"
import type { CopilotData } from "./tools"

const requestColumns = { id: true, status: true, structuredData: true, title: true, userId: true } as const

export const copilotData: CopilotData = {
  getActionSnapshot,
  getSupplierKnowledge,
  isApprover: isApproverForRequest,
  listDismissed: (userId, keys) => listActionFeedback(userId, AUDIT_EVENT_TYPES.ACTION_DISMISSED, keys),

  async listOpenRequests(userId) {
    const rows = await db.query.procurementRequest.findMany({
      where: and(eq(procurementRequest.userId, userId), notInArray(procurementRequest.status, ["COMPLETED", "CANCELLED"])),
      orderBy: [desc(procurementRequest.updatedAt)],
      limit: 100,
      columns: requestColumns,
      with: { campaigns: { columns: { id: true }, with: { quotations: { columns: { supplierId: true } } } } },
    })
    return rows.map(({ campaigns, ...row }) => ({ ...row, quotedSupplierIds: campaigns.flatMap((c) => c.quotations.map((q) => q.supplierId)) }))
  },

  async getRequest(id) {
    const [row, selection] = await Promise.all([
      db.query.procurementRequest.findFirst({
        where: eq(procurementRequest.id, id),
        columns: { ...requestColumns, createdAt: true },
        with: {
          campaigns: {
            columns: { id: true },
            with: {
              messages: {
                columns: { id: true, sentAt: true, status: true, subject: true, supplierEmail: true, supplierId: true },
                with: { supplier: { columns: { name: true, status: true } } },
              },
              quotations: {
                columns: { ipAddress: false, userAgent: false },
                with: { supplier: { columns: { name: true, status: true } }, documentExtraction: { columns: { evidence: true, extracted: true, reviewed: true } } },
              },
            },
          },
        },
      }),
      getLatestSelectionForRequest(id),
    ])
    if (!row) return null
    const { campaigns, ...request } = row
    return {
      ...request,
      messages: campaigns.flatMap((c) => c.messages),
      quotations: campaigns.flatMap((c) => c.quotations.map((q) => ({ ...q, document: policyDocument(q), documentLines: q.documentExtraction?.evidence.lines }))),
      selection,
    }
  },

  async listSuppliers(userId) {
    return db
      .selectDistinct({ id: supplier.id, name: supplier.name, status: supplier.status })
      .from(supplier)
      .innerJoin(rfqMessage, eq(rfqMessage.supplierId, supplier.id))
      .innerJoin(rfqCampaign, eq(rfqCampaign.id, rfqMessage.campaignId))
      .innerJoin(procurementRequest, eq(procurementRequest.id, rfqCampaign.requestId))
      .where(eq(procurementRequest.userId, userId))
  },
}
