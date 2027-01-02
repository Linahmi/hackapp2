/**
 * Seals that show whether somebody changed the audit trail directly in the database.
 * A seal covers the event and its number within its request, and needs BETTER_AUTH_SECRET, which is not in the database.
 * It shows changes, it does not prevent them. What it cannot show is listed in docs/SECURITY.md.
 */
import type { auditEvent, auditSeal } from "@/db/procurement-schema";
import { keyedHash } from "@/lib/keyed-hash";

type Event = typeof auditEvent.$inferSelect;
type Seal = typeof auditSeal.$inferSelect;

/** Takes the event as the database returned it: jsonb reorders keys, and the time is set there. */
export function sealOf(event: Event, scope: string, position: number) {
  const { campaignId, createdAt, id, message, metadata, requestId, type } = event;
  return keyedHash("audit-seal", JSON.stringify([scope, position, id, requestId, campaignId, type, message, metadata, createdAt.toISOString()]));
}

/** `before` counts events older than the first seal: nothing can be said about those. */
export function checkSeals(events: Event[], seals: Seal[]) {
  const problems: string[] = [];
  const byId = new Map(events.map((event) => [event.id, event]));
  const expected = new Map<string, number>();

  for (const { eventId, position, scope, seal } of [...seals].sort((a, b) => a.position - b.position)) {
    const next = expected.get(scope) ?? 1;
    if (position !== next) problems.push(`request ${scope}: seals ${next} to ${position - 1} were removed`);
    expected.set(scope, position + 1);

    const event = byId.get(eventId);
    if (!event) problems.push(`event ${eventId} (request ${scope}, number ${position}) was deleted`);
    else if (!seal) problems.push(`event ${eventId} has a number but no seal: the app stopped while writing it, or the seal was erased`);
    else if (seal !== sealOf(event, scope, position)) problems.push(`event ${eventId} (${event.type}) was changed after it was written`);
  }

  const sealed = new Set(seals.map((s) => s.eventId));
  const start = Math.min(...events.filter((e) => sealed.has(e.id)).map((e) => e.createdAt.getTime()));
  const unsealed = events.filter((e) => !sealed.has(e.id));
  for (const { createdAt, id, type } of unsealed) {
    if (createdAt.getTime() >= start) problems.push(`event ${id} (${type}) has no seal: an older version of the app wrote it, or somebody else did`);
  }
  return { before: unsealed.filter((e) => e.createdAt.getTime() < start).length, problems, sealed: seals.length };
}
