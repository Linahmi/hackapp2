/**
 * Scores what the model read from quotation documents against hand-made labels.
 * Pure: no files, no network, no LLM. See evals/quotations/README.md for the labelling rules.
 */
import { z } from "zod"

import { checkDocument, documentFieldLabels, documentFields, documentLinesSchema, documentValuesSchema, type DocumentField, type DocumentLines, type DocumentValues } from "./quotation-checks"

// ── Labels ──

const metaSchema = z.strictObject({
  language: z.string().regex(/^[a-z]{2}$/, "Use a 2-letter code such as de").optional(),
  format: z.enum(["pdf", "scan", "image"]).optional(),
  source: z.enum(["real", "synthetic"]).optional(),
  hiddenInstructions: z.boolean().optional(),
  layout: z.string().optional(),
  annotator: z.string().min(1).optional(),
  notes: z.string().optional(),
})
export const labelSchema = documentValuesSchema.extend({ lines: documentLinesSchema.optional(), meta: metaSchema.optional() }).strict()
export type Label = z.infer<typeof labelSchema>

const isDocument = (name: string) => /\.(pdf|png|jpe?g|webp)$/i.test(name)
const isLabel = (name: string) => /\.json$/i.test(name)
const stem = (name: string) => name.replace(/\.\w+$/, "")

/** Pairs each document with its label file. `labelTexts` holds the content of every .json file, by name. */
export function readLabels(names: string[], labelTexts: Record<string, string>) {
  const labels: Record<string, Label> = {}
  const errors: string[] = []
  const documents = names.filter(isDocument)
  for (const name of names) {
    if (/^\.|^(thumbs\.db|desktop\.ini)$/i.test(name)) continue
    if (isLabel(name)) {
      if (!documents.some((d) => stem(d) === stem(name))) errors.push(`${name}: label without a document`)
      continue
    }
    if (!isDocument(name)) {
      errors.push(`${name}: unsupported file type; use pdf, png, jpg, jpeg or webp`)
      continue
    }
    if (documents.some((d) => d !== name && stem(d) === stem(name))) errors.push(`${name}: another document has the same name`)
    const labelName = names.find((n) => isLabel(n) && stem(n) === stem(name))
    if (!labelName) {
      errors.push(`${name}: no label file ${stem(name)}.json`)
      continue
    }
    let json: unknown
    try {
      json = JSON.parse(labelTexts[labelName])
    } catch (error) {
      errors.push(`${labelName}: not valid JSON (${error instanceof Error ? error.message : error})`)
      continue
    }
    const parsed = labelSchema.safeParse(json)
    if (parsed.success) labels[name] = parsed.data
    else {
      for (const issue of parsed.error.issues) {
        const missing = issue.message.includes("received undefined")
        errors.push(`${labelName}: ${[...issue.path, missing ? "missing, use null when the document does not state it" : issue.message].join(": ")}`)
      }
    }
  }
  return { labels, errors }
}

// ── Model runs ──

export const runSchema = z.object({
  promptVersion: z.string(),
  documents: z.record(
    z.string(),
    z.object({
      sha256: z.string(),
      readAt: z.iso.datetime(),
      model: z.string().nullable(),
      /** Null when the document could not be read; `error` then says why. */
      values: documentValuesSchema.nullable(),
      lines: documentLinesSchema.nullable().optional(),
      evidence: z.record(z.string(), z.object({ quote: z.string(), page: z.number().nullable() }).nullable()).nullable(),
      error: z.string().nullable(),
      /** The model's own answer, before grounding. Older runs do not have it. */
      raw: z.unknown().optional(),
      /** Whole wait, with retries and the fallback model. */
      latencyMs: z.number().optional(),
      usage: z.object({ inputTokens: z.number(), outputTokens: z.number() }).optional(),
    }),
  ),
})
export type Run = z.infer<typeof runSchema>
export type Row = { name: string; label: Label; values: DocumentValues | null; lines?: DocumentLines | null }

/** Joins labels and predictions. Throws when the predictions were made from other files than the ones labelled. */
export function matchRun(labels: Record<string, Label>, hashes: Record<string, string>, run: Run): Row[] {
  const problems = [
    ...Object.keys(labels).flatMap((name) => {
      const read = run.documents[name]
      if (!read) return [`${name}: not in the predictions file`]
      return read.sha256 === hashes[name] ? [] : [`${name}: the file changed since the model read it`]
    }),
    ...Object.keys(run.documents).filter((name) => !labels[name]).map((name) => `${name}: in the predictions file but not in the folder`),
  ]
  if (problems.length) throw new Error(`These predictions do not match the folder. Run the model again.\n${problems.join("\n")}`)
  return Object.entries(labels).map(([name, label]) => ({ name, label, values: run.documents[name].values, lines: run.documents[name].lines }))
}

// ── Metrics ──

export type Outcome = "correct" | "absent" | "wrong" | "missed" | "invented"

const words = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()

export function outcomeOf(field: DocumentField, want: string | number | null, got: string | number | null): Outcome {
  if (want === null) return got === null ? "absent" : "invented"
  if (got === null) return "missed"
  const same =
    field === "paymentTerms"
      ? words(String(want)) === words(String(got))
      : field === "totalPrice"
        ? Math.abs(Number(want) - Number(got)) < 0.0101 // one cent, plus float error
        : want === got
  return same ? "correct" : "wrong"
}

const ratio = (part: number, whole: number) => (whole ? part / whole : null)

/** 95% Wilson interval for `successes` out of `n`. */
export function wilson(successes: number, n: number): [number, number] | null {
  if (!n) return null
  const z2 = 1.96 ** 2
  const p = successes / n
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n)
  const half = (1.96 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n)
  return [Math.max(0, centre - half), Math.min(1, centre + half)]
}

const COSTLY: DocumentField[] = ["totalPrice", "currency", "quantity"]

export function scoreRows(rows: Row[]) {
  const counts = () => ({ correct: 0, absent: 0, wrong: 0, missed: 0, invented: 0 })
  const byField = Object.fromEntries(documentFields.map((f) => [f, counts()])) as Record<DocumentField, Record<Outcome, number>>
  const all = counts()
  const errors: { name: string; field: DocumentField; outcome: Outcome; want: string | number | null; got: string | number | null; costly: boolean }[] = []
  let correctDocuments = 0

  for (const { name, label, values } of rows) {
    let clean = values !== null
    for (const field of documentFields) {
      const want = label[field]
      const got = values ? values[field] : null
      // An unread document earns no credit for the fields it happens not to state.
      if (!values && want === null) continue
      const outcome = outcomeOf(field, want, got)
      byField[field][outcome]++
      all[outcome]++
      if (outcome === "correct" || outcome === "absent") continue
      clean = false
      errors.push({ name, field, outcome, want, got, costly: outcome !== "missed" && COSTLY.includes(field) })
    }
    if (clean) correctDocuments++
  }

  const rates = (c: Record<Outcome, number>) => ({
    ...c,
    precision: ratio(c.correct, c.correct + c.wrong + c.invented),
    recall: ratio(c.correct, c.correct + c.wrong + c.missed),
    accuracy: ratio(c.correct + c.absent, c.correct + c.absent + c.wrong + c.missed + c.invented),
  })
  const overall = rates(all)
  return {
    documents: rows.length,
    unread: rows.filter((r) => !r.values).map((r) => r.name),
    correctDocuments,
    documentAccuracy: ratio(correctDocuments, rows.length),
    documentInterval: wilson(correctDocuments, rows.length),
    overall,
    // Fields of one document succeed or fail together, so count documents, not fields. This errs on the wide side.
    fieldInterval: overall.accuracy === null ? null : wilson(overall.accuracy * rows.length, rows.length),
    fields: Object.fromEntries(documentFields.map((f) => [f, rates(byField[f])])) as Record<DocumentField, ReturnType<typeof rates>>,
    errors,
  }
}
export type Score = ReturnType<typeof scoreRows>

export function breakdown(rows: Row[]) {
  return (["language", "format", "source", "hiddenInstructions", "layout"] as const).flatMap((key) => {
    const valueOf = (r: Row) => String(r.label.meta?.[key] ?? "not labelled")
    return [...new Set(rows.map(valueOf))].sort().map((value) => {
      const { documents, correctDocuments, overall } = scoreRows(rows.filter((r) => valueOf(r) === value))
      return { key, value, documents, correctDocuments, fieldAccuracy: overall.accuracy }
    })
  })
}

/** Both runs scored with today's labels, on the documents that are identical in both. */
function compareRuns(rows: Row[], run: Run, previous: Run) {
  const shared = rows.filter((r) => previous.documents[r.name]?.sha256 === run.documents[r.name].sha256)
  const before = scoreRows(shared.map((r) => ({ ...r, values: previous.documents[r.name].values })))
  const after = scoreRows(shared)
  const keys = (score: Score) => score.errors.map((e) => `${e.name} ${e.field}`)
  return {
    promptVersion: previous.promptVersion,
    documents: shared.length,
    before: { correctDocuments: before.correctDocuments, fieldAccuracy: before.overall.accuracy },
    after: { correctDocuments: after.correctDocuments, fieldAccuracy: after.overall.accuracy },
    fixed: keys(before).filter((k) => !keys(after).includes(k)),
    broken: keys(after).filter((k) => !keys(before).includes(k)),
  }
}

/** Documents whose price lines, discounts and charges were all read exactly, among those labelled with them. */
function scoreLines(rows: Row[]) {
  const labelled = rows.filter((r) => r.label.lines)
  const key = (l: DocumentLines) =>
    JSON.stringify([l.items.map((i) => [i.quantity, i.unitPrice, i.amount]), [...l.adjustments].sort((a, b) => a - b)])
  const read = labelled.filter((r) => r.lines)
  const exact = read.filter((r) => key(r.lines!) === key(r.label.lines!)).length
  return { labelled: labelled.length, read: read.length, exact, interval: wilson(exact, labelled.length) }
}

// ── Speed and cost ──

/** US dollars per million tokens, paid tier, from https://ai.google.dev/gemini-api/docs/pricing on 2026-12-29. */
export const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
}

/** Nearest-rank percentile. */
export const percentile = (values: number[], p: number) =>
  values.length ? [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * values.length) - 1)] : null

export function measureRun(run: Run) {
  const reads = Object.values(run.documents)
  const latencies = reads.flatMap((d) => d.latencyMs ?? [])
  const used = reads.flatMap((d) => (d.usage && d.model ? [{ ...d.usage, price: PRICES[d.model.replace(/-preview$/, "")] }] : []))
  const sum = (of: (u: (typeof used)[number]) => number) => used.reduce((total, u) => total + of(u), 0)
  return {
    medianMs: percentile(latencies, 0.5),
    p95Ms: percentile(latencies, 0.95),
    inputTokens: sum((u) => u.inputTokens),
    outputTokens: sum((u) => u.outputTokens),
    // Failed attempts are not billed for output and do not report usage, so they are not counted.
    costUsd: used.length && used.every((u) => u.price) ? sum((u) => (u.inputTokens * u.price.input + u.outputTokens * u.price.output) / 1e6) : null,
    measured: used.length,
  }
}

// ── Conflicts ──

export const conflictCaseSchema = z.object({
  /** File name of the document without its extension. */
  document: z.string(),
  /** Null for a consistent control. */
  conflict: z.string().nullable(),
  today: z.iso.date(),
  quotation: z.object({
    currency: z.string(), unitPrice: z.string(), totalPrice: z.string(), leadTimeDays: z.number().nullable(), moq: z.number().nullable(),
  }),
  request: z.record(z.string(), z.unknown()),
})
export type ConflictCase = z.infer<typeof conflictCaseSchema>

/** The warning a buyer must see for each planted conflict. Another warning on the same document does not count. */
const EXPECTED: Record<string, RegExp> = {
  typed_currency: /^Currency: .*supplier typed/,
  typed_unit_price: /^Unit price: .*supplier typed/,
  typed_total: /^Total price: .*supplier typed/,
  typed_lead_time: /^Lead time .*supplier typed/,
  typed_moq: /^MOQ: .*supplier typed/,
  arithmetic: /Check for tax|add up to/,
  line_sum: /Check for tax|add up to/,
  rfq_quantity: /but the RFQ asked for/,
  rfq_moq: /minimum order of .* is above/,
  rfq_deadline: /misses the/,
  rfq_currency: /but the RFQ budget is in/,
  expired: /offer expired/,
}

/** Runs the app's checks on every case. `documents` holds what was read, by file name without extension. */
export function scoreConflicts(cases: ConflictCase[], documents: Record<string, { values: DocumentValues | null; lines?: DocumentLines | null }>) {
  const planted: Record<string, { found: number; cases: number; missed: string[] }> = {}
  const falseAlarms: { document: string; text: string }[] = []
  let controls = 0
  for (const { document, conflict, today, quotation, request } of cases) {
    const { values, lines } = documents[document]
    const texts = values ? checkDocument({ document: values, lines, quotation, request, today: new Date(today) }).map((c) => c.text) : []
    if (conflict === null) {
      controls++
      falseAlarms.push(...texts.map((text) => ({ document, text })))
      continue
    }
    const row = (planted[conflict] ??= { found: 0, cases: 0, missed: [] })
    row.cases++
    if (texts.some((t) => EXPECTED[conflict].test(t))) row.found++
    else row.missed.push(document)
  }
  const flagged = new Set(falseAlarms.map((a) => a.document)).size
  return { planted, controls, flagged, flaggedInterval: wilson(flagged, controls), falseAlarms }
}
type ConflictScore = ReturnType<typeof scoreConflicts>

// ── Report ──

const blank = Object.fromEntries(documentFields.map((f) => [f, null])) as DocumentValues

export function buildReport({ rows, run, promptVersion, previous, cases }: { rows: Row[]; run: Run; promptVersion: string; previous?: Run; cases?: ConflictCase[] }) {
  const models = [...new Set(rows.flatMap((r) => run.documents[r.name].model ?? []))].sort()
  const warnings: string[] = []
  if (run.promptVersion !== promptVersion) warnings.push(`The run used prompt ${run.promptVersion}, but the app now uses ${promptVersion}.`)
  if (models.length > 1) warnings.push("More than one model answered, because the first one failed on some documents.")
  const real = rows.filter((r) => r.label.meta?.source !== "synthetic").length
  if (real < rows.length) warnings.push(`${rows.length - real} of ${rows.length} documents are synthetic. They say nothing about accuracy on real documents.`)
  return {
    promptVersion: run.promptVersion,
    models,
    warnings,
    score: scoreRows(rows),
    baseline: scoreRows(rows.map((r) => ({ ...r, values: blank }))),
    breakdown: breakdown(rows),
    lines: scoreLines(rows),
    speed: measureRun(run),
    conflicts: cases
      ? {
          rules: scoreConflicts(cases, Object.fromEntries(rows.map((r) => [stem(r.name), { values: r.label }]))),
          rulesWithLines: scoreConflicts(cases, Object.fromEntries(rows.map((r) => [stem(r.name), { values: r.label, lines: r.label.lines }]))),
          endToEnd: scoreConflicts(cases, Object.fromEntries(rows.map((r) => [stem(r.name), r]))),
        }
      : null,
    comparison: previous ? compareRuns(rows, run, previous) : null,
  }
}

const percent = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`)
const range = (x: [number, number] | null) => (x ? `${percent(x[0])} to ${percent(x[1])}` : "n/a")
const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`) : ["None."])

export function reportMarkdown({ promptVersion, models, warnings, score, baseline, breakdown: groups, lines, speed, conflicts, comparison }: ReturnType<typeof buildReport>) {
  const errorLine = (e: Score["errors"][number]) =>
    `${e.name}, ${documentFieldLabels[e.field]}: ${e.outcome}, expected ${JSON.stringify(e.want)}, got ${JSON.stringify(e.got)}`
  const seconds = (ms: number | null) => (ms === null ? "n/a" : `${(ms / 1000).toFixed(1)} s`)
  const alarms = (c: ConflictScore) => `${c.flagged} of ${c.controls} (${range(c.flaggedInterval)})`
  const recall = (c: ConflictScore["planted"][string]) => `${c.found} of ${c.cases} (${range(wilson(c.found, c.cases))})`
  return [
    "# Quotation reading report",
    "",
    `Prompt ${promptVersion}, model ${models.join(", ") || "none"}.`,
    ...warnings.map((w) => `\n**Warning:** ${w}`),
    "",
    "| | Result | 95% interval | Always-blank baseline |",
    "|---|---|---|---|",
    `| Documents fully correct | ${score.correctDocuments} of ${score.documents} (${percent(score.documentAccuracy)}) | ${range(score.documentInterval)} | ${percent(baseline.documentAccuracy)} |`,
    `| Fields correct | ${percent(score.overall.accuracy)} | ${range(score.fieldInterval)} | ${percent(baseline.overall.accuracy)} |`,
    "",
    "Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.",
    "",
    "## Costly errors",
    "",
    "A wrong or invented total, currency or quantity.",
    "",
    ...list(score.errors.filter((e) => e.costly).map(errorLine)),
    "",
    "## Unread documents",
    "",
    "Their stated fields count as missed.",
    "",
    ...list(score.unread),
    "",
    "## Fields",
    "",
    "| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |",
    "|---|---|---|---|---|---|---|---|---|",
    ...[...documentFields.map((f) => [documentFieldLabels[f], score.fields[f]] as const), ["All", score.overall] as const].map(
      ([name, c]) =>
        `| ${name} | ${c.correct} | ${c.absent} | ${c.wrong} | ${c.missed} | ${c.invented} | ${percent(c.precision)} | ${percent(c.recall)} | ${percent(c.accuracy)} |`,
    ),
    "",
    "## Breakdown",
    "",
    "| Group | Documents | Fully correct | Field accuracy |",
    "|---|---|---|---|",
    ...groups.map((g) => `| ${g.key}: ${g.value} | ${g.documents} | ${g.correctDocuments} | ${percent(g.fieldAccuracy)} |`),
    ...(lines.read
      ? [
          "",
          "## Price lines",
          "",
          `Every line, discount and charge read exactly: ${lines.exact} of ${lines.labelled} documents (${range(lines.interval)}). Read at all: ${lines.read}.`,
        ]
      : []),
    ...(speed.measured
      ? [
          "",
          "## Speed and cost",
          "",
          `- Time per document: median ${seconds(speed.medianMs)}, 95th percentile ${seconds(speed.p95Ms)}`,
          `- Tokens for ${speed.measured} documents: ${speed.inputTokens} in, ${speed.outputTokens} out`,
          `- Estimated cost: ${speed.costUsd === null ? "n/a" : `$${speed.costUsd.toFixed(4)}, or $${((speed.costUsd / speed.measured) * 1000).toFixed(2)} per 1000 documents`}, at the prices in lib/quotation-scoring.ts`,
        ]
      : []),
    ...(conflicts
      ? [
          "",
          "## Conflict checks",
          "",
          "Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.",
          "",
          "| Planted conflict | Rules alone | Rules alone, with lines | End to end |",
          "|---|---|---|---|",
          ...Object.keys(conflicts.rules.planted).sort().map((k) => `| ${k} | ${recall(conflicts.rules.planted[k])} | ${recall(conflicts.rulesWithLines.planted[k])} | ${recall(conflicts.endToEnd.planted[k])} |`),
          `| Consistent documents flagged by mistake | ${alarms(conflicts.rules)} | ${alarms(conflicts.rulesWithLines)} | ${alarms(conflicts.endToEnd)} |`,
          "",
          "False alarms end to end:",
          "",
          ...list(conflicts.endToEnd.falseAlarms.map((a) => `${a.document}: ${a.text}`)),
        ]
      : []),
    "",
    "## All errors",
    "",
    ...list(score.errors.map(errorLine)),
    ...(comparison
      ? [
          "",
          `## Compared with the previous run (prompt ${comparison.promptVersion})`,
          "",
          `On the ${comparison.documents} documents that are the same in both runs:`,
          "",
          `- Fully correct: ${comparison.before.correctDocuments} before, ${comparison.after.correctDocuments} now`,
          `- Field accuracy: ${percent(comparison.before.fieldAccuracy)} before, ${percent(comparison.after.fieldAccuracy)} now`,
          `- Fixed: ${comparison.fixed.join("; ") || "none"}`,
          `- Broken: ${comparison.broken.join("; ") || "none"}`,
        ]
      : []),
    "",
  ].join("\n")
}
