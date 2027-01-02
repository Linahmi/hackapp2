import { z } from "zod";

import { getSupplierKnowledge } from "@/db/queries";
import { userRoute } from "@/lib/route-guard";

const supplierIdsSchema = z.array(z.uuid()).min(1).max(100);

/** What the signed-in user's own requests say about these suppliers: ?supplierId=...&supplierId=... */
export const GET = userRoute(async (request, session) => {
  const parsed = supplierIdsSchema.safeParse(new URL(request.url).searchParams.getAll("supplierId"));
  if (!parsed.success) return Response.json({ error: "Send 1 to 100 supplier ids." }, { status: 400 });

  return Response.json({ suppliers: await getSupplierKnowledge(session.user.id, parsed.data) });
});
