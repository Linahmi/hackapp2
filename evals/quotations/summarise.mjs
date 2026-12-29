// Scores every committed run again, offline, and writes results/results.json.
//   bun run evals/quotations/summarise.mjs
import { readdirSync } from "node:fs"
import { join } from "node:path"

import { buildReport, conflictCaseSchema, matchRun, readLabels, runSchema, scoreRows } from "../../lib/quotation-scoring"

const here = import.meta.dir
const json = (...path) => Bun.file(join(here, ...path)).json()
const runs = {}
for (const name of readdirSync(join(here, "results"), { withFileTypes: true }).filter((f) => f.isDirectory()).map((f) => f.name).sort()) {
  const split = name.split("-")[0]
  const folder = join(here, "synthetic", split)
  const names = readdirSync(folder)
  const texts = Object.fromEntries(await Promise.all(names.filter((n) => n.endsWith(".json")).map(async (n) => [n, await Bun.file(join(folder, n)).text()])))
  const run = runSchema.parse(await json("results", name, "predictions.json"))
  const hashes = {}
  for (const n of Object.keys(run.documents)) hashes[n] = new Bun.CryptoHasher("sha256").update(await Bun.file(join(folder, n)).bytes()).digest("hex")
  const rows = matchRun(readLabels(names, texts).labels, hashes, run)
  const cases = conflictCaseSchema.array().parse(await json("conflicts", `${split}.json`))
  const { score, breakdown, conflicts, lines, speed } = buildReport({ rows, run, promptVersion: run.promptVersion, cases })
  const pdf = scoreRows(rows.filter((r) => r.label.meta.format === "pdf"))
  runs[name] = {
    split, data: "synthetic", reader: run.promptVersion,
    answeredBy: Object.values(run.documents).reduce((n, d) => ({ ...n, [d.model ?? "none"]: (n[d.model ?? "none"] ?? 0) + 1 }), {}),
    documents: score.documents, correctDocuments: score.correctDocuments, documentInterval: score.documentInterval,
    fieldAccuracy: score.overall.accuracy, fieldInterval: score.fieldInterval, costlyErrors: score.errors.filter((e) => e.costly).length,
    nativePdfOnly: { documents: pdf.documents, correctDocuments: pdf.correctDocuments, documentInterval: pdf.documentInterval, fieldAccuracy: pdf.overall.accuracy },
    fields: score.fields, breakdown, lines, speed, conflicts,
  }
}
await Bun.write(join(here, "results", "results.json"), JSON.stringify({ note: "Synthetic documents only. Not evidence of accuracy on real quotations.", runs }, null, 2) + "\n")
for (const [name, r] of Object.entries(runs)) console.log(name, `${r.correctDocuments}/${r.documents}`, r.documentInterval.map((x) => x.toFixed(3)), r.fieldAccuracy.toFixed(3), JSON.stringify(r.answeredBy))
