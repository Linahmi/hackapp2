/**
 * Summarises what users did with the actions they were shown.
 * Pure: no files, no database, no LLM. It only counts: nothing here changes the ranking.
 */
import { z } from "zod"

import { AUDIT_EVENT_TYPES } from "@/db/procurement-schema"
import { wilson } from "./quotation-scoring"

/** Groups with fewer shown actions than this get counts, but no rate. */
export const MIN_SAMPLE = 30

const { ACTION_ACCEPTED, ACTION_DISMISSED, ACTIONS_SHOWN } = AUDIT_EVENT_TYPES
const position = z.number().int().min(1)
const createdAt = z.coerce.date()
const decisionSchema = z.object({ key: z.string(), kind: z.string(), userId: z.string() })
const rowSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(ACTIONS_SHOWN),
    createdAt,
    metadata: z.object({ userId: z.string(), rankerVersion: z.string(), shown: z.array(z.object({ key: z.string(), kind: z.string(), position })) }),
  }),
  z.object({ type: z.literal(ACTION_ACCEPTED), createdAt, metadata: decisionSchema }),
  z.object({ type: z.literal(ACTION_DISMISSED), createdAt, metadata: decisionSchema }),
])

type Shown = { userId: string; kind: string; position: number; accepted: boolean; dismissed: boolean }

function summarise(group: string, actions: Shown[]) {
  const shown = actions.length
  const accepted = actions.filter((a) => a.accepted).length
  const enough = shown >= MIN_SAMPLE
  return {
    group,
    shown,
    accepted,
    dismissed: actions.filter((a) => a.dismissed).length,
    users: new Set(actions.map((a) => a.userId)).size,
    rate: enough ? accepted / shown : null,
    interval: enough ? wilson(accepted, shown) : null,
  }
}

/** `events` holds rows of audit_event. Rows of other types are ignored; a malformed feedback row throws. */
export function buildFeedbackReport(events: unknown) {
  const rows = z
    .array(z.looseObject({ type: z.string() }))
    .parse(events)
    .filter(({ type }) => type === ACTIONS_SHOWN || type === ACTION_ACCEPTED || type === ACTION_DISMISSED)
    .map((row) => rowSchema.parse(row))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())

  // The list is logged each time it is shown, so one action counts once per user, where it was first seen.
  const actions = new Map<string, Shown>()
  const versions = new Set<string>()
  const id = (userId: string, key: string) => JSON.stringify([userId, key])
  for (const row of rows) {
    if (row.type !== ACTIONS_SHOWN) continue
    versions.add(row.metadata.rankerVersion)
    for (const { key, kind, position } of row.metadata.shown) {
      const { userId } = row.metadata
      if (!actions.has(id(userId, key))) actions.set(id(userId, key), { userId, kind, position, accepted: false, dismissed: false })
    }
  }

  let unmatched = 0
  for (const row of rows) {
    if (row.type === ACTIONS_SHOWN) continue
    const action = actions.get(id(row.metadata.userId, row.metadata.key))
    if (!action) unmatched++
    else if (row.type === ACTION_ACCEPTED) action.accepted = true
    else action.dismissed = true
  }

  const all = [...actions.values()]
  const groups = <T extends string | number>(valueOf: (a: Shown) => T, compare?: (a: T, b: T) => number) =>
    [...new Set(all.map(valueOf))].sort(compare).map((value) => summarise(String(value), all.filter((a) => valueOf(a) === value)))
  return {
    total: summarise("All", all),
    kinds: groups((a) => a.kind),
    positions: groups((a) => a.position, (a, b) => a - b),
    rankerVersions: [...versions].sort(),
    /** Decisions on actions that no row shows, for example from before the list was logged. Left out of every rate. */
    unmatched,
  }
}

const percent = (x: number) => `${(x * 100).toFixed(1)}%`

export function feedbackMarkdown({ total, kinds, positions, rankerVersions, unmatched }: ReturnType<typeof buildFeedbackReport>) {
  const table = (title: string, groups: (typeof total)[]) => [
    `| ${title} | Shown | Accepted | Dismissed | Users | Acceptance | 95% interval |`,
    "|---|---|---|---|---|---|---|",
    ...groups.map(
      (g) =>
        `| ${g.group} | ${g.shown} | ${g.accepted} | ${g.dismissed} | ${g.users} | ${
          g.rate === null || !g.interval ? `too few to say (${g.shown} of ${MIN_SAMPLE}) | n/a` : `${percent(g.rate)} | ${percent(g.interval[0])} to ${percent(g.interval[1])}`
        } |`,
    ),
    "",
  ]
  return [
    "# Action feedback report",
    "",
    `Ranker versions: ${rankerVersions.join(", ") || "none"}.`,
    ...(rankerVersions.length > 1 ? ["", "**Warning:** several ranker versions are mixed here. Compare positions within one version only."] : []),
    ...(unmatched ? ["", `${unmatched} decisions concern actions that no row shows. They are left out.`] : []),
    "",
    ...table("All actions", [total]),
    ...table("Kind", kinds),
    ...table("Position", positions),
    "## How to read this",
    "",
    "- An action counts once per user, at the position where that user first saw it, however often the list was opened.",
    "- **Position bias:** people act more on what they see first. A high rate at position 1 does not show that the ranking is right, and a kind that is usually listed first gains from that too. These figures cannot separate the two.",
    `- Groups under ${MIN_SAMPLE} shown actions get no rate and support no conclusion.`,
    "- Actions of one user are not independent, so with few users the true uncertainty is larger than the interval.",
    "- Accepted means the user opened the action, not that it turned out well.",
    "- The ranking does not use this feedback.",
    "",
  ].join("\n")
}
