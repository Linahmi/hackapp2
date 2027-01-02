import { userRoute } from "@/lib/route-guard";
import { getLatestSelectionForRequest, getRequestById, isApproverForRequest } from "@/db/queries";

export const GET = userRoute(async (request, session, context: { params: Promise<{ requestId: string }> }) => {
  const { requestId } = await context.params;

  const procurementRequest = await getRequestById(requestId);
  if (!procurementRequest) {
    return Response.json({ error: "Request not found" }, { status: 404 });
  }
  if (
    procurementRequest.userId !== session.user.id &&
    !(await isApproverForRequest(session.user.id, requestId))
  ) {
    return Response.json({ error: "Not authorized" }, { status: 403 });
  }

  const selection = await getLatestSelectionForRequest(requestId);
  return Response.json({ selection });
});
