/** Summarises exported ai_run rows per task. Pure: no files, no database, no LLM. */
import { z } from "zod"

import { percentile, PRICES, wilson } from "./quotation-scoring"

const attemptSchema = z.object({ model: z.string(), ms: z.number(), error: z.string().nullable(), inputTokens: z.number(), outputTokens: z.number() })
const rowSchema = z.object({
  task: z.string(),
  promptVersion: z.string(),
  status: z.enum(["ok", "failed"]),
  attempts: z.array(attemptSchema).min(1),
  latencyMs: z.number(),
  checks: z.object({
    dropped: z.array(z.string()).optional(),
    unverifiedNumbers: z.number().optional(),
    unknownRefs: z.number().optional(),
    abstained: z.boolean().optional(),
  }),
})
type Row = z.infer<typeof rowSchema>

const CHECKS: Record<keyof Row["checks"], { label: string; hit: (checks: Row["checks"]) => boolean }> = {
  dropped: { label: "Answers with a value refused by our code", hit: (c) => c.dropped!.length > 0 },
  unverifiedNumbers: { label: "Answers with a number no record contains", hit: (c) => c.unverifiedNumbers! > 0 },
  unknownRefs: { label: "Answers with a citation of no known record", hit: (c) => c.unknownRefs! > 0 },
  abstained: { label: "Answers that said the records do not hold the answer", hit: (c) => c.abstained! },
}

const rate = (k: number, n: number) => ({ k, n, interval: wilson(k, n) })

function summarise(task: string, rows: Row[]) {
  const attempts = rows.flatMap((r) => r.attempts)
  const sum = (key: "inputTokens" | "outputTokens") => attempts.reduce((total, a) => total + a[key], 0)
  const priceOf = (model: string) => PRICES[model.replace(/-preview$/, "")]
  const latencies = rows.map((r) => r.latencyMs)
  return {
    task,
    promptVersions: [...new Set(rows.map((r) => r.promptVersion))].sort(),
    failed: rate(rows.filter((r) => r.status === "failed").length, rows.length),
    fallback: rate(rows.filter((r) => r.attempts.length > 1).length, rows.length),
    medianMs: percentile(latencies, 0.5),
    p95Ms: percentile(latencies, 0.95),
    inputTokens: sum("inputTokens"),
    outputTokens: sum("outputTokens"),
    costUsd: attempts.reduce((total, a) => {
      const price = priceOf(a.model)
      return price ? total + (a.inputTokens * price.input + a.outputTokens * price.output) / 1e6 : total
    }, 0),
    /** Their cost is missing from costUsd. */
    unpricedModels: [...new Set(attempts.filter((a) => !a.error && !priceOf(a.model)).map((a) => a.model))].sort(),
    checks: (Object.keys(CHECKS) as (keyof typeof CHECKS)[]).flatMap((key) => {
      const checked = rows.filter((r) => r.status === "ok" && r.checks[key] !== undefined)
      return checked.length ? [{ key, ...rate(checked.filter((r) => CHECKS[key].hit(r.checks)).length, checked.length) }] : []
    }),
  }
}

/** `rows` holds rows of ai_run, with the column names of the query in docs/SETUP.md. A malformed row throws. */
export function buildAiRunReport(rows: unknown) {
  const groups = Object.groupBy(z.array(rowSchema).parse(rows), (r) => r.task)
  return Object.keys(groups).sort().map((task) => summarise(task, groups[task]!))
}

const percent = (x: number) => `${Math.round(x * 100)}%`
const cell = ({ k, n, interval }: ReturnType<typeof rate>) => (interval ? `${k} of ${n} (${percent(interval[0])} to ${percent(interval[1])})` : "none")
const seconds = (ms: number | null) => (ms === null ? "n/a" : `${(ms / 1000).toFixed(1)} s`)

export function aiRunMarkdown(report: ReturnType<typeof buildAiRunReport>) {
  return [
    "# AI runs",
    "",
    "Brackets hold 95% Wilson intervals. They treat runs as independent, so with few users they are too narrow. Times include failed attempts. Costs are at paid prices.",
    ...(report.length ? [] : ["", "No runs."]),
    ...report.flatMap((t) => [
      "",
      `## ${t.task} (${t.promptVersions.join(", ")})`,
      "",
      `- Runs: ${t.failed.n}`,
      `- Failed: ${cell(t.failed)}`,
      `- Needed another attempt: ${cell(t.fallback)}`,
      `- Time: median ${seconds(t.medianMs)}, 95th percentile ${seconds(t.p95Ms)}`,
      `- Tokens: ${t.inputTokens} in, ${t.outputTokens} out`,
      `- Cost: $${t.costUsd.toFixed(4)}${t.unpricedModels.length ? `, without ${t.unpricedModels.join(", ")} (price unknown)` : ""}`,
      ...t.checks.map((c) => `- ${CHECKS[c.key].label}: ${cell(c)}`),
    ]),
    "",
  ].join("\n")
}
