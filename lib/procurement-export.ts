import { getLatestSelectionForRequest, getRequestById, listApprovalsForSelection } from "@/db/queries";
import { getBuyerQuotations, summarizeRequest } from "@/lib/procurement-quotations";

export async function getProcurementWorkflowExport(requestId: string, userId: string) {
  const procurementRequest = await getRequestById(requestId);

  if (!procurementRequest) {
    return { ok: false as const, reason: "not_found" as const };
  }

  if (procurementRequest.userId !== userId) {
    return { ok: false as const, reason: "forbidden" as const };
  }

  const quotations = (await getBuyerQuotations(requestId, procurementRequest.structuredData)).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  const selection = await getLatestSelectionForRequest(requestId);
  const selectedQuotation = selection
    ? quotations.find((quotation) => quotation.id === selection.quotationId) ?? null
    : null;
  const approvals = selection ? await listApprovalsForSelection(selection.id) : [];

  return {
    ok: true as const,
    approvals,
    auditEvents: procurementRequest.auditEvents,
    procurementRequest,
    quotations,
    requestSummary: summarizeRequest(procurementRequest.structuredData as Record<string, unknown> | null),
    selectedQuotation,
    selection,
  };
}
