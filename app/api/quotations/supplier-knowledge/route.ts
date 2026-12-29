import { z } from "zod";

import { getSupplierKnowledge } from "@/db/queries";
import { auth } from "@/lib/auth";

const supplierIdsSchema = z.array(z.uuid()).min(1).max(100);

/** What the signed-in user's own requests say about these suppliers: ?supplierId=...&supplierId=... */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return Response.json({ error: "Sign in to continue." }, { status: 401 });

  const parsed = supplierIdsSchema.safeParse(new URL(request.url).searchParams.getAll("supplierId"));
  if (!parsed.success) return Response.json({ error: "Send 1 to 100 supplier ids." }, { status: 400 });

  return Response.json({ suppliers: await getSupplierKnowledge(session.user.id, parsed.data) });
}
