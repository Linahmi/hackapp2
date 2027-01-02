import { userRoute } from "@/lib/route-guard";
import { getBuyerQuotations } from "@/lib/procurement-quotations";
import { getRequestById, isApproverForRequest } from "@/db/queries";

export const GET = userRoute(async (request, session, context: { params: Promise<{ requestId: string }> }) => {
  const { requestId } = await context.params;
  const procurementRequest = await getRequestById(requestId);

  if (!procurementRequest) {
    return Response.json({ error: "Request not found" }, { status: 404 });
  }

  // Approvers may read the quotations, but only the buyer can select one.
  const canSelect = procurementRequest.userId === session.user.id;
  if (!canSelect && !(await isApproverForRequest(session.user.id, requestId))) {
    return Response.json({ error: "Not authorized" }, { status: 403 });
  }

  const quotations = await getBuyerQuotations(requestId, procurementRequest.structuredData);
  return Response.json({
    canSelect,
    quotations,
    request: {
      id: procurementRequest.id,
      title: procurementRequest.title,
      status: procurementRequest.status,
    },
  });
});
