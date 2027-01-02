import { userRoute } from "@/lib/route-guard";
import {
  listUnreadNotifications,
  markAllNotificationsRead,
} from "@/db/queries";

export const GET = userRoute(async (request, session) => {
  const notifications = await listUnreadNotifications(session.user.id);
  return Response.json({ notifications });
});

export const DELETE = userRoute(async (request, session) => {
  await markAllNotificationsRead(session.user.id);
  return Response.json({ ok: true });
});
