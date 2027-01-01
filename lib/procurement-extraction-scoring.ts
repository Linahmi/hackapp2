/**
 * Scores what the app read from typed requests against hand-made labels.
 * Pure: no files, no network, no LLM. See evals/requests/README.md for the labelling rules.
 */
import { z } from "zod"

import { mentionedFields } from "./left-out-text"
import { normalizeCurrency } from "./procurement-currency"
import {
  procurementFieldKeys,
  procurementFieldSchema,
  requiredProcurementFieldKeys,
  type ProcurementFieldKey,
  type ProcurementRequirementExtraction,
} from "./procurement-extraction"
import { wilson } from "./quotation-scoring"

export const singleFields = ["resourceType", "quantity", "budget", "deliveryDate", "location", "priority"] as const
export const listFields = ["specifications", "constraints"] as const
type SingleField = (typeof singleFields)[number]

// ── Labels ──

const budgetSchema = z.strictObject({ amount: z.number(), currency: z.string().nullable(), basis: z.enum(["total", "per_unit"]) })
export const caseSchema = z.strictObject({
  id: z.string(),
  language: z.enum(["en", "fr", "de", "it"]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  tags: z.array(z.string()),
  text: z.string().min(1),
  label: z.strictObject({
    resourceType: z.string().nullable(),
    quantity: z.union([z.number(), z.array(z.number())]).nullable(),
    budget: budgetSchema.nullable(),
    deliveryDate: z.string().regex(/^\d{4}-\d\d-\d\d([|/]\d{4}-\d\d-\d\d)*$/).nullable(),
    location: z.string().nullable(),
    country: z.string().optional(),
    priority: z.string().regex(/^(high|medium|low)(\|(high|medium|low))*$/).nullable(),
    specifications: z.array(z.string()),
    constraints: z.array(z.string()),
    /** Accepted in both lists, required in neither. */
    either: z.array(z.string()).optional(),
  }),
})
export type Case = z.infer<typeof caseSchema>

// ── Model runs ──

const readingSchema = z.object({
  resourceType: z.string().nullable(),
  quantity: z.number().nullable(),
  budget: z.object({ amount: z.number(), currency: z.string().nullable(), basis: z.string() }).nullable(),
  deliveryDate: z.string().nullable(),
  location: z.string().nullable(),
  country: z.string().nullable(),
  priority: z.string().nullable(),
  specifications: z.array(z.string()),
  constraints: z.array(z.string()),
  confidence: z.record(procurementFieldSchema, z.number()),
  /** Fields the submit gate sees as filled. It looks at other values than the ones sent to the search. */
  filled: z.array(procurementFieldSchema),
  /** Text the buyer is shown as not used. Runs before 1 January 2027 did not record it. */
  leftOut: z.array(z.string()).optional(),
})
export type Reading = z.infer<typeof readingSchema>

export const runSchema = z.object({
  promptVersion: z.string(),
  mode: z.string(),
  today: z.iso.date(),
  requests: z.record(
    z.string(),
    z.object({
      sha256: z.string(),
      model: z.string().nullable(),
      ms: z.number(),
      calls: z.number(),
      inputTokens: z.number(),
      outputTokens: z.number(),
      reading: readingSchema.nullable(),
      error: z.string().nullable(),
      /** The model's answer as received, to run later code on it without a new call. */
      raw: z.string().nullable(),
    }),
  ),
})
export type Run = z.infer<typeof runSchema>

/** The values the app would send to the supplier search, as app/components/prompt.tsx builds them. */
export function toReading(extraction: ProcurementRequirementExtraction): Reading {
  const { confidence, budget, deliveryDate, normalizedValues } = extraction
  const best = (field: ProcurementFieldKey) =>
    extraction.sourceSpans
      .filter((s) => s.field === field)
      .sort((a, b) => b.confidence - a.confidence || b.text.length - a.text.length)[0]
  // Confidence 0 means "absent" in the prompt, and the app shows nothing for it.
  const seen = <T,>(field: ProcurementFieldKey, value: T) => (confidence[field] > 0 ? value : null)
  return {
    resourceType: seen("resourceType", extraction.resourceType),
    quantity: seen("quantity", extraction.quantity),
    budget: seen(
      "budget",
      budget?.amount
        ? { amount: budget.amount, currency: normalizeCurrency(budget.currency ?? best("budget")?.text), basis: budget.basis ?? "unknown" }
        : null,
    ),
    deliveryDate: seen("deliveryDate", deliveryDate && (deliveryDate.normalized ?? deliveryDate.text ?? normalizedValues.deliveryDate)),
    location: seen("location", extraction.location),
    country: best("location")?.country ?? null,
    priority: seen("priority", extraction.priority),
    specifications: seen("specifications", extraction.specifications) ?? [],
    constraints: seen("constraints", extraction.constraints) ?? [],
    confidence,
    filled: procurementFieldKeys.filter((f) => normalizedValues[f]?.length),
    leftOut: extraction.leftOut,
  }
}

export type Row = { case: Case; reading: Reading | null }

export function matchRun(cases: Case[], hashes: Record<string, string>, run: Run): Row[] {
  const problems = [
    ...cases.filter((c) => run.requests[c.id]?.sha256 !== hashes[c.id]).map((c) => `${c.id}: not in the predictions, or its text changed`),
    ...Object.keys(run.requests).filter((id) => !hashes[id]).map((id) => `${id}: not in the test set`),
  ]
  if (problems.length) throw new Error(`These predictions do not match the test set.\n${problems.join("\n")}`)
  return cases.map((c) => ({ case: c, reading: run.requests[c.id].reading }))
}

// ── Comparing values ──

/** No accents, case, spaces or punctuation, except a mark between two numbers. */
export const squash = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, "")
    .replace(/(?<=\d)[.,](?=\d)/g, "·")
    .replace(/(?<=\d)[^\p{L}\p{N}·]+(?=\d)/gu, "_")
    .replace(/[^\p{L}\p{N}·_]/gu, "")

export function contains(text: string, keys: string) {
  const inside = squash(text)
  return keys.split("|").some((raw) => {
    const key = squash(raw)
    return new RegExp(`${/^\d/.test(key) ? "(?<![\\d·])" : ""}${key}${/\d$/.test(key) ? "(?![\\d·])" : ""}`).test(inside)
  })
}

const iso = (date: Date) => date.toISOString().slice(0, 10)

/** Mirrors normalizeDeliveryDate in lib/procurement-search.ts, which is not exported: null means the search refuses it. */
export function searchDate(value: string, today: string) {
  const text = value.trim().toLowerCase()
  const after = (days: number) => iso(new Date(Date.parse(today) + days * 864e5))
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return Number.isNaN(Date.parse(text)) ? null : text
  const fixed = ({ today: 0, asap: 0, tomorrow: 1, "next week": 7, "next month": 30 } as Record<string, number>)[text]
  if (fixed !== undefined) return after(fixed)
  const [, count, unit] = text.match(/(?:^|\s)in (\d+) (day|week|month)/) ?? []
  if (count) return after(Number(count) * { day: 1, week: 7, month: 30 }[unit as "day"])
  const parsed = Date.parse(`${value} UTC`)
  return Number.isNaN(parsed) ? null : iso(new Date(parsed))
}

/** Mirrors normalizePriority in lib/procurement-search.ts. */
export const searchPriority = (value: string) =>
  /urgent|asap|critical|high|fast|immediate/i.test(value) ? "high" : /low/i.test(value) ? "low" : "medium"

export type Outcome = "correct" | "absent" | "wrong" | "missed" | "invented"

function sameValue(field: SingleField, { label }: Case, got: Reading, today: string) {
  switch (field) {
    case "resourceType":
      return got.resourceType!.trim().split(/\s+/).length <= 8 && label.resourceType!.split("+").every((item) => contains(got.resourceType!, item))
    case "quantity":
      return [label.quantity].flat().includes(got.quantity)
    case "budget":
      return budgetErrors(label.budget!, got.budget!).length === 0
    case "deliveryDate": {
      const date = searchDate(got.deliveryDate!, today)
      return date !== null && label.deliveryDate!.split("|").some((option) => {
        const [from, to = from] = option.split("/")
        return from <= date && date <= to
      })
    }
    case "location": {
      // "Geneva, Switzerland" is Geneva, but Singapore stays Singapore.
      const place = got.location!.split(",").filter((p, i) => i === 0 || squash(p) !== squash(label.country ?? "")).join(",")
      const countryFits = !got.country || !label.country || squash(got.country) === squash(label.country)
      return countryFits && label.location!.split("|").some((name) => squash(name) === squash(place))
    }
    case "priority":
      return label.priority!.split("|").includes(searchPriority(got.priority!))
  }
}

function budgetErrors(want: NonNullable<Case["label"]["budget"]>, got: NonNullable<Reading["budget"]>) {
  return [
    Math.abs(want.amount - got.amount) > 0.0101 && "amount",
    want.currency !== got.currency && (want.currency === null ? "currency guessed" : "currency"),
    want.basis !== (got.basis === "per_unit" ? "per_unit" : "total") && "basis",
  ].filter((e) => e !== false)
}

export function outcomeOf(field: SingleField, item: Case, reading: Reading | null, today: string): Outcome {
  // An unread request earns no credit for the fields it happens not to state.
  if (!reading) return "missed"
  const got = reading[field]
  if (item.label[field] === null) return got === null ? "absent" : "invented"
  if (got === null) return "missed"
  return sameValue(field, item, reading, today) ? "correct" : "wrong"
}

/** Keys found, keys missing, and entries that no key supports. */
export function listResult(field: (typeof listFields)[number], { label }: Case, reading: Reading | null) {
  const got = reading?.[field] ?? []
  const missing = label[field].filter((key) => !got.some((entry) => contains(entry, key)))
  const known = [...label[field], ...(label.either ?? [])]
  return { found: label[field].length - missing.length, missing, extra: got.filter((entry) => !known.some((key) => contains(entry, key))), entries: got.length }
}

// ── Metrics ──

const ratio = (part: number, whole: number) => (whole ? part / whole : null)
const share = (part: number, whole: number) => ({ count: part, n: whole, share: ratio(part, whole), interval: wilson(part, whole) })
export type Share = ReturnType<typeof share>

export function scoreRows(rows: Row[], today: string) {
  const fields = Object.fromEntries(
    singleFields.map((field) => {
      const c = { correct: 0, absent: 0, wrong: 0, missed: 0, invented: 0 }
      for (const row of rows) c[outcomeOf(field, row.case, row.reading, today)]++
      return [field, {
        ...c,
        precision: ratio(c.correct, c.correct + c.wrong + c.invented),
        recall: ratio(c.correct, c.correct + c.wrong + c.missed),
        accuracy: share(c.correct + c.absent, rows.length),
      }]
    }),
  )
  const lists = Object.fromEntries(
    listFields.map((field) => {
      const results = rows.map((r) => listResult(field, r.case, r.reading))
      const sum = (pick: (r: (typeof results)[number]) => number) => results.reduce((n, r) => n + pick(r), 0)
      return [field, {
        precision: ratio(sum((r) => r.entries - r.extra.length), sum((r) => r.entries)),
        recall: ratio(sum((r) => r.found), sum((r) => r.found + r.missing.length)),
        exact: share(results.filter((r) => !r.missing.length && !r.extra.length).length, rows.length),
      }]
    }),
  )
  const errors = rows.flatMap((row) => [
    ...singleFields.flatMap((field) => {
      const outcome = outcomeOf(field, row.case, row.reading, today)
      if (outcome === "correct" || outcome === "absent") return []
      return [{ id: row.case.id, field, outcome, want: row.case.label[field], got: row.reading?.[field] ?? null }]
    }),
    ...listFields.flatMap((field) => {
      const { missing, extra } = listResult(field, row.case, row.reading)
      return missing.length || extra.length ? [{ id: row.case.id, field, outcome: "list" as const, want: missing, got: extra }] : []
    }),
  ])
  const failed = new Set(errors.filter((e) => e.outcome !== "list").map((e) => e.id))
  const anyError = new Set(errors.map((e) => e.id))
  // An unread request earns no credit, even when its label is empty.
  const right = (bad: Set<string>) => rows.filter((r) => r.reading && !bad.has(r.case.id)).length
  const fieldsRight = singleFields.reduce((n, f) => n + fields[f].accuracy.count, 0)
  return {
    requests: rows.length,
    unread: rows.filter((r) => !r.reading).map((r) => r.case.id),
    allSingle: share(right(failed), rows.length),
    allWithLists: share(right(anyError), rows.length),
    // Fields of one request fail together, so the interval counts requests, not fields.
    fieldAccuracy: { share: fieldsRight / (rows.length * singleFields.length), interval: wilson(fieldsRight / singleFields.length, rows.length) },
    fields,
    lists,
    errors,
  }
}

export function breakdown(rows: Row[], today: string) {
  return (["language", "difficulty"] as const).flatMap((key) =>
    [...new Set(rows.map((r) => r.case[key]))].sort().map((value) => {
      const { allSingle, fieldAccuracy } = scoreRows(rows.filter((r) => r.case[key] === value), today)
      return { key, value, allSingle, fieldAccuracy: fieldAccuracy.share }
    }),
  )
}

/** What happens when the buyer presses submit, with `threshold` as the lowest accepted confidence. */
export function gateOf(row: Row, today: string, threshold: number) {
  const { reading, case: item } = row
  const { label } = item
  const outcomes = singleFields.map((f) => outcomeOf(f, item, reading, today))
  const right = outcomes.every((o) => o === "correct" || o === "absent") && label.specifications.length > 0 === Boolean(reading?.specifications.length)
  const complete = singleFields.every((f) => label[f] !== null) && label.budget!.currency !== null && label.specifications.length > 0
  const allowed =
    reading !== null &&
    requiredProcurementFieldKeys.every((f) => reading.filled.includes(f) && reading.confidence[f] >= threshold) &&
    (reading.budget === null || reading.budget.currency !== null)
  // The form lets these through, then the search page answers with an error.
  const refused = allowed && (singleFields.some((f) => reading![f] === null) || !searchDate(reading!.deliveryDate!, today) || !reading!.specifications.length)
  return { allowed, refused, complete, right, harmful: allowed && !refused && !right }
}

export function gate(rows: Row[], today: string, threshold: number) {
  const all = rows.map((r) => ({ id: r.case.id, ...gateOf(r, today, threshold) }))
  const ids = (list: typeof all) => list.map((g) => g.id)
  const allowed = all.filter((g) => g.allowed)
  const harmful = all.filter((g) => g.harmful)
  const complete = all.filter((g) => g.complete)
  const blocked = complete.filter((g) => !g.allowed)
  return {
    threshold,
    allowed: share(allowed.length, all.length),
    harmful: share(harmful.length, all.length),
    harmfulOfAllowed: share(harmful.length, allowed.length),
    refused: ids(all.filter((g) => g.refused)),
    blockedComplete: share(blocked.length, complete.length),
    needless: share(blocked.filter((g) => g.right).length, complete.length),
    harmfulIds: ids(harmful),
    blockedIds: ids(blocked),
  }
}

/** What the review of left-out text catches. It says nothing about whether a buyer then corrects the value. */
export function review(rows: Row[], today: string) {
  const all = rows.map((row) => {
    const leftOut = row.reading?.leftOut ?? []
    const mentioned = mentionedFields(leftOut)
    const bad = singleFields.filter((f) => !["correct", "absent"].includes(outcomeOf(f, row.case, row.reading, today)))
    return { id: row.case.id, ordinary: row.case.tags.includes("ordinary"), shown: leftOut.length > 0, harmful: gateOf(row, today, 0.55).harmful, bad, unmarked: bad.filter((f) => !mentioned.includes(f)) }
  })
  const ids = (list: typeof all) => list.map((r) => r.id)
  const shown = all.filter((r) => r.shown)
  return {
    shown: ids(shown),
    shownOrdinary: ids(shown.filter((r) => r.ordinary)),
    harmful: ids(all.filter((r) => r.harmful)),
    harmfulUnseen: ids(all.filter((r) => r.harmful && !r.shown)),
    wrongFieldsShown: shown.reduce((n, r) => n + r.bad.length, 0),
    wrongFieldsUnmarked: shown.flatMap((r) => r.unmarked.map((f) => `${r.id} ${f}`)),
  }
}

const EDGES = [0, 0.55, 0.7, 0.8, 0.9, 0.95, 1]

/** Does a value reported with confidence x turn out right x of the time? Single-value fields that got a value. */
export function reliability(rows: Row[], today: string) {
  const points = rows.flatMap((row) =>
    singleFields
      .filter((f) => row.reading && row.reading[f] !== null)
      .map((f) => ({ confidence: row.reading!.confidence[f], right: outcomeOf(f, row.case, row.reading, today) === "correct" })),
  )
  const bins = EDGES.map((from, i) => {
    const to = EDGES[i + 1] ?? Infinity
    const inside = points.filter((p) => p.confidence >= from && p.confidence < to)
    return {
      from, to: Math.min(to, 1),
      mean: ratio(inside.reduce((n, p) => n + p.confidence, 0), inside.length),
      right: share(inside.filter((p) => p.right).length, inside.length),
    }
  }).filter((b) => b.right.n)
  return {
    values: points.length,
    bins,
    ece: ratio(bins.reduce((n, b) => n + b.right.n * Math.abs(b.mean! - b.right.share!), 0), points.length),
    brier: ratio(points.reduce((n, p) => n + (p.confidence - Number(p.right)) ** 2, 0), points.length),
    /** The Brier score of always answering the average rate. A useful confidence is below it. */
    brierConstant: ratio(points.filter((p) => p.right).length * points.filter((p) => !p.right).length, points.length ** 2),
  }
}

/** Two-sided sign test on the requests that only one of two runs got right. */
export function signTest(fixed: number, broken: number) {
  const n = fixed + broken
  if (!n) return 1
  let term = 1
  let tail = 1
  for (let k = 1; k <= Math.min(fixed, broken); k++) {
    term *= (n - k + 1) / k
    tail += term
  }
  return Math.min(1, (2 * tail) / 2 ** n)
}

export function compareRuns(after: Row[], before: Row[], today: string) {
  const right = (rows: Row[]) => {
    const { errors, unread } = scoreRows(rows, today)
    const bad = new Set([...unread, ...errors.filter((e) => e.outcome !== "list").map((e) => e.id)])
    return rows.map((r) => r.case.id).filter((id) => !bad.has(id))
  }
  const [now, then] = [right(after), right(before)]
  const fixed = now.filter((id) => !then.includes(id))
  const broken = then.filter((id) => !now.includes(id))
  return { before: then.length, after: now.length, fixed, broken, p: signTest(fixed.length, broken.length) }
}

// ── Report ──

const emptyReading: Reading = {
  resourceType: null, quantity: null, budget: null, deliveryDate: null, location: null, country: null, priority: null,
  specifications: [], constraints: [], filled: [],
  confidence: Object.fromEntries(procurementFieldKeys.map((f) => [f, 0])) as Reading["confidence"],
}

/** USD per million tokens, paid tier. Source: https://aistudio.google.com/docs/pricing, read 2026-12-29. */
export const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
}

function usage(run: Run, ids: string[]) {
  const reads = ids.map((id) => run.requests[id])
  const ms = reads.map((r) => r.ms).sort((a, b) => a - b)
  const at = (q: number) => ms[Math.min(ms.length - 1, Math.ceil(q * ms.length) - 1)]
  const costs = reads.map((r) => {
    // A preview model has no price of its own on the page; the released model's price stands in.
    const price = r.model && PRICES[r.model.replace(/-preview.*$/, "")]
    return price ? (r.inputTokens * price.input + r.outputTokens * price.output) / 1e6 : null
  })
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
  return {
    calls: reads.reduce((n, r) => n + r.calls, 0),
    medianMs: at(0.5),
    p95Ms: at(0.95),
    inputTokens: Math.round(mean(reads.map((r) => r.inputTokens))),
    outputTokens: Math.round(mean(reads.map((r) => r.outputTokens))),
    usdPerRequest: costs.every((c) => c !== null) ? mean(costs as number[]) : null,
  }
}

export function buildReport(input: { cases: Case[]; hashes: Record<string, string>; run: Run; rules: Row[]; previous?: Run }) {
  const { cases, hashes, run, rules, previous } = input
  const { today } = run
  const rows = matchRun(cases, hashes, run)
  return {
    promptVersion: run.promptVersion,
    mode: run.mode,
    today,
    models: [...new Set(cases.flatMap((c) => run.requests[c.id].model ?? []))].sort(),
    score: scoreRows(rows, today),
    baselines: { rules: scoreRows(rules, today), empty: scoreRows(cases.map((c) => ({ case: c, reading: emptyReading })), today) },
    breakdown: breakdown(rows, today),
    gate: gate(rows, today, 0.55),
    review: review(rows, today),
    sweep: EDGES.map((t) => gate(rows, today, t)),
    reliability: reliability(rows, today),
    usage: usage(run, cases.map((c) => c.id)),
    comparison: previous ? { promptVersion: previous.promptVersion, ...compareRuns(rows, matchRun(cases, hashes, previous), today) } : null,
  }
}

const percent = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`)
const range = (x: [number, number] | null) => (x ? `${percent(x[0])} to ${percent(x[1])}` : "n/a")
const cell = (s: Share) => `${s.count} of ${s.n} (${percent(s.share)}, ${range(s.interval)})`
const table = (head: string[], rows: (string | number)[][]) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`)

export function reportMarkdown(r: ReturnType<typeof buildReport>) {
  const { score, baselines, reliability: trust, usage: use } = r
  return [
    "# Request reading report",
    "",
    `Prompt ${r.promptVersion}, mode ${r.mode}, model ${r.models.join(", ") || "none"}, ${score.requests} synthetic requests, today is ${r.today}. Brackets hold 95% Wilson intervals over requests.`,
    "",
    ...table(["", "Reader", "Rules baseline", "Always empty"], [
      ["All six single-value fields right", ...[score, baselines.rules, baselines.empty].map((s) => cell(s.allSingle))],
      ["Same, and both lists right", ...[score, baselines.rules, baselines.empty].map((s) => cell(s.allWithLists))],
      ["Single-value fields right", ...[score, baselines.rules, baselines.empty].map((s) => `${percent(s.fieldAccuracy.share)} (${range(s.fieldAccuracy.interval)})`)],
    ]),
    "",
    `Unread: ${score.unread.join(", ") || "none"}.`,
    "",
    "## Fields",
    "",
    ...table(["Field", "Correct", "Correctly absent", "Wrong", "Missed", "Invented", "Precision", "Recall", "Accuracy", "Rules accuracy"],
      singleFields.map((f) => {
        const c = score.fields[f]
        return [f, c.correct, c.absent, c.wrong, c.missed, c.invented, percent(c.precision), percent(c.recall), `${percent(c.accuracy.share)} (${range(c.accuracy.interval)})`, percent(baselines.rules.fields[f].accuracy.share)]
      })),
    "",
    ...table(["List", "Precision", "Recall", "Whole list right", "Rules, whole list right"],
      listFields.map((f) => [f, percent(score.lists[f].precision), percent(score.lists[f].recall), cell(score.lists[f].exact), percent(baselines.rules.lists[f].exact.share)])),
    "",
    "## Breakdown",
    "",
    ...table(["Group", "All single-value fields right", "Fields right"], r.breakdown.map((g) => [`${g.key}: ${g.value}`, cell(g.allSingle), percent(g.fieldAccuracy)])),
    "",
    "## Submit gate",
    "",
    "This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.",
    "",
    `- Harmful pass (could submit, and a required value is wrong or invented): ${cell(r.gate.harmful)}; of those who could submit: ${cell(r.gate.harmfulOfAllowed)}. ${r.gate.harmfulIds.join(", ")}`,
    `- Complete requests that were blocked: ${cell(r.gate.blockedComplete)}. ${r.gate.blockedIds.join(", ")}`,
    `- Blocked although every value was right: ${cell(r.gate.needless)}`,
    `- Passed the form, but the search would refuse the values: ${r.gate.refused.join(", ") || "none"}`,
    "",
    `- Text left out and shown to the buyer: ${r.review.shown.length} requests, ${r.review.shownOrdinary.length} of them ordinary. Harmful passes without it: ${r.review.harmfulUnseen.join(", ") || "none"}. Wrong values shown but not marked: ${r.review.wrongFieldsUnmarked.join(", ") || "none"} (of ${r.review.wrongFieldsShown})`,
    "",
    ...table(["Threshold", "Could submit", "Harmful", "Harmful share of submits", "Complete requests blocked"],
      r.sweep.map((g) => [g.threshold, g.allowed.count, g.harmful.count, percent(g.harmfulOfAllowed.share), `${g.blockedComplete.count} of ${g.blockedComplete.n}`])),
    "",
    "## Confidence",
    "",
    `${trust.values} values. Expected calibration error ${trust.ece?.toFixed(3) ?? "n/a"}, Brier score ${trust.brier?.toFixed(3) ?? "n/a"} (always answering the average rate: ${trust.brierConstant?.toFixed(3) ?? "n/a"}).`,
    "",
    ...table(["Confidence", "Mean", "Right"], trust.bins.map((b) => [b.from === 1 ? "1" : `${b.from} to ${b.to}`, b.mean!.toFixed(2), cell(b.right)])),
    "",
    "## Time and cost",
    "",
    `Median ${use.medianMs} ms, p95 ${use.p95Ms} ms, ${use.calls} calls, on average ${use.inputTokens} tokens in and ${use.outputTokens} out, ${use.usdPerRequest === null ? "cost unknown" : `about $${use.usdPerRequest.toFixed(5)} per read`}.`,
    "",
    "## All errors",
    "",
    "For lists, `expected` holds the missing keys and `got` the unsupported entries.",
    "",
    ...score.errors.map((e) => `- ${e.id} ${e.field}: ${e.outcome}, expected ${JSON.stringify(e.want)}, got ${JSON.stringify(e.got)}`),
    ...(r.comparison
      ? ["", `## Compared with ${r.comparison.promptVersion}`, "", `All single-value fields right: ${r.comparison.before} before, ${r.comparison.after} now (sign test p ${r.comparison.p < 0.001 ? "< 0.001" : `= ${r.comparison.p.toFixed(3)}`}).`, "", `- Fixed: ${r.comparison.fixed.join(", ") || "none"}`, `- Broken: ${r.comparison.broken.join(", ") || "none"}`]
      : []),
    "",
  ].join("\n")
}
