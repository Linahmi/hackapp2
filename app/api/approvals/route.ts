import { userRoute } from "@/lib/route-guard";
import { listPendingApprovalsForApprover } from "@/db/queries";

export const GET = userRoute(async (request, session) => {
  const approvals = await listPendingApprovalsForApprover(session.user.id);
  return Response.json({ approvals });
});
