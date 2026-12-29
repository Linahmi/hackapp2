import { after } from "next/server";
import { z } from "zod";

import { AUDIT_EVENT_TYPES, getActionSnapshot, getLastShownActions, listActionFeedback, logAuditEvent } from "@/db/queries";
import { RANKER_VERSION, rankActions, type RankedAction } from "@/lib/action-ranking";
import { auth } from "@/lib/auth";

const MAX_ACTIONS = 10;
/** One RFQ with many silent suppliers must not fill the list. The next one shows when an earlier one is done. */
const MAX_SILENT_PER_REQUEST = 3;

function shortList(actions: RankedAction[]) {
  const seen = new Map<string, number>();
  return actions
    .filter(({ kind, requestId }) => {
      const silent = kind === "chase_rfq" || kind === "extend_link";
      // One decision settles every offer of the request, so the most pressing one is enough.
      const limit = silent ? MAX_SILENT_PER_REQUEST : kind === "decide_offer" ? 1 : Infinity;
      const group = `${silent ? "silent" : kind}:${requestId}`;
      seen.set(group, (seen.get(group) ?? 0) + 1);
      return seen.get(group)! <= limit;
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

/** Logs the list only when it differs from the last one logged, so polling writes nothing. Scores alone change every day. */
async function logShown(userId: string, shown: RankedAction[]) {
  try {
    const last = await getLastShownActions(userId);
    const keys = shown.map((a) => a.key);
    if (last ? last.rankerVersion === RANKER_VERSION && JSON.stringify(last.keys) === JSON.stringify(keys) : keys.length === 0) return;
    await logAuditEvent({
      type: AUDIT_EVENT_TYPES.ACTIONS_SHOWN,
      message: `${keys.length} next step${keys.length === 1 ? "" : "s"} shown`,
      metadata: { userId, rankerVersion: RANKER_VERSION, shown: shown.map(({ key, kind, score }, i) => ({ key, kind, position: i + 1, score })) },
    });
  } catch (err) {
    console.error("[actions] Failed to log the shown list", err);
  }
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return fail("Sign in to continue.", 401);

  const { actions } = await currentActions(session.user.id);
  const shown = shortList(actions);
  after(() => logShown(session.user.id, shown));
  return Response.json({ actions: shown });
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

  const action = actions.find((a) => a.key === key);
  if (!action) return fail("This action is no longer in your list.", 404);
  const { kind, reason, requestId, score } = action;
  // The position on screen, as in ACTIONS_SHOWN. Null when the list changed since the page was loaded.
  const position = shortList(actions).indexOf(action) + 1 || null;

  const type = decision === "dismiss" ? AUDIT_EVENT_TYPES.ACTION_DISMISSED : AUDIT_EVENT_TYPES.ACTION_ACCEPTED;
  if (decision === "accept" && (await listActionFeedback(userId, type, [key])).has(key)) return Response.json({ ok: true });

  await logAuditEvent({
    requestId,
    type,
    message: `Next step ${decision === "dismiss" ? "dismissed" : "accepted"}: ${reason}`,
    metadata: { key, kind, position, rankerVersion: RANKER_VERSION, score, userId },
  });
  return Response.json({ ok: true });
}
