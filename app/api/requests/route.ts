import { userRoute } from "@/lib/route-guard";
import { listRequestsByUser } from "@/db/queries";

export const GET = userRoute(async (request, session) => {
  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 50), 100);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? 0), 0);

  const requests = await listRequestsByUser(session.user.id, limit, offset);

  return Response.json({
    requests: requests.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      createdAt: r.createdAt,
      sentAt: r.campaigns.find((c) => c.sentAt)?.sentAt ?? null,
      campaignCount: r.campaigns.length,
    })),
  });
});
