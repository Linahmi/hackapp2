import { z } from "zod";

import { AUDIT_EVENT_TYPES, getActionSnapshot, listActionFeedback, logAuditEvent } from "@/db/queries";
import { rankActions, type RankedAction } from "@/lib/action-ranking";
import { auth } from "@/lib/auth";

const MAX_ACTIONS = 10;
/** One RFQ with many silent suppliers must not fill the list. The next one shows when an earlier one is done. */
const MAX_SILENT_PER_REQUEST = 3;

function shortList(actions: RankedAction[]) {
  const silent = new Map<string, number>();
  return actions
    .filter(({ kind, requestId }) => {
      if (kind !== "chase_rfq" && kind !== "extend_link") return true;
      silent.set(requestId, (silent.get(requestId) ?? 0) + 1);
      return silent.get(requestId)! <= MAX_SILENT_PER_REQUEST;
    })
    // Approvals block somebody else, so they are never cut.
    .filter(({ kind }, i) => i < MAX_ACTIONS || kind === "decide_approval");
}

const bodySchema = z.object({ key: z.string().min(1).max(500), decision: z.enum(["accept", "dismiss"]) });

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** The user's current actions, computed from the database on every call. */
async function currentActions(userId: string) {
  const ranked = rankActions(await getActionSnapshot(userId), new Date());
  const dismissed = await listActionFeedback(userId, AUDIT_EVENT_TYPES.ACTION_DISMISSED, ranked.map((a) => a.key));
  return { actions: ranked.filter((a) => !dismissed.has(a.key)), dismissed };
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return fail("Sign in to continue.", 401);

  const { actions } = await currentActions(session.user.id);
  return Response.json({ actions: shortList(actions) });
}

/** Records feedback. Only the key comes from the client; everything stored is recomputed. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return fail("Sign in to continue.", 401);
  const userId = session.user.id;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid request body", 400);
  const { key, decision } = parsed.data;

  const { actions, dismissed } = await currentActions(userId);
  if (decision === "dismiss" && dismissed.has(key)) return Response.json({ ok: true });

  const index = actions.findIndex((a) => a.key === key);
  if (index === -1) return fail("This action is no longer in your list.", 404);
  const { kind, reason, requestId, score } = actions[index];

  const type = decision === "dismiss" ? AUDIT_EVENT_TYPES.ACTION_DISMISSED : AUDIT_EVENT_TYPES.ACTION_ACCEPTED;
  if (decision === "accept" && (await listActionFeedback(userId, type, [key])).has(key)) return Response.json({ ok: true });

  await logAuditEvent({
    requestId,
    type,
    message: `Next step ${decision === "dismiss" ? "dismissed" : "accepted"}: ${reason}`,
    metadata: { key, kind, position: index + 1, score, userId },
  });
  return Response.json({ ok: true });
}
