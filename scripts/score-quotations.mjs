// Scores quotation reading against labelled documents. See evals/quotations/README.md.
//   bun run scripts/score-quotations.mjs [folder] --check               check the labels only
//   bun run scripts/score-quotations.mjs [folder]                       call the model (costs a little credit), then score
//   bun run scripts/score-quotations.mjs [folder] --predictions <file>  score an earlier run again, offline
// Add --compare <file> to compare with the predictions of a previous run.
import { createHash } from "node:crypto"
import { readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"

import { extractQuotationDocument, QUOTATION_PROMPT_VERSION } from "../lib/quotation-extraction"
import { buildReport, matchRun, readLabels, reportMarkdown, runSchema } from "../lib/quotation-scoring"

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { check: { type: "boolean" }, compare: { type: "string" }, predictions: { type: "string" } },
})
const folder = positionals[0] ?? "evals/quotations/synthetic"
const stop = (message) => {
  console.error(message)
  process.exit(1)
}
const readRun = async (path) => {
  const parsed = runSchema.safeParse(await Bun.file(path).json())
  return parsed.success ? parsed.data : stop(`${path} is not a predictions file: ${parsed.error.message}`)
}

const names = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort()
const texts = {}
for (const name of names.filter((n) => /\.json$/i.test(n))) texts[name] = await Bun.file(join(folder, name)).text()
const { labels, errors } = readLabels(names, texts)
const documents = Object.keys(labels)
if (errors.length) stop(`Fix these files first:\n${errors.join("\n")}`)
if (!documents.length) stop(`No documents in ${folder}`)
console.log(`${documents.length} documents with valid labels`)
if (options.check) process.exit(0)

// Results repeat what the documents say, so those of real documents must stay out of git.
const out = options.predictions ? dirname(options.predictions) : join(folder, "results", new Date().toISOString().replace(/\W/g, "-"))
if (documents.some((name) => labels[name].meta?.source !== "synthetic")) {
  const { exitCode } = Bun.spawnSync(["git", "check-ignore", "-q", resolve(out, "predictions.json")])
  // 1 means inside the repository and not ignored.
  if (exitCode === 1) stop(`${out} is not ignored by git. Put real documents and their results in evals/quotations/private/.`)
}

const previous = options.compare && (await readRun(options.compare))
const hashes = {}
for (const name of documents) hashes[name] = createHash("sha256").update(await Bun.file(join(folder, name)).bytes()).digest("hex")

let run
if (options.predictions) run = await readRun(options.predictions)
else {
  run = { promptVersion: QUOTATION_PROMPT_VERSION, documents: {} }
  // One at a time, to stay within the rate limit.
  for (const name of documents) {
    const read = { sha256: hashes[name], readAt: new Date().toISOString(), model: null, values: null, evidence: null, error: null }
    try {
      const data = await Bun.file(join(folder, name)).bytes()
      Object.assign(read, await extractQuotationDocument({ data, mediaType: Bun.file(name.toLowerCase()).type }))
    } catch (error) {
      read.error = error instanceof Error ? error.message : String(error)
      console.log(`${name}: could not be read, ${read.error}`)
    }
    run.documents[name] = read
  }
  await Bun.write(join(out, "predictions.json"), JSON.stringify(run, null, 2))
}

let rows
try {
  rows = matchRun(labels, hashes, run)
} catch (error) {
  stop(error.message)
}
const report = buildReport({ rows, run, promptVersion: QUOTATION_PROMPT_VERSION, previous })
await Bun.write(join(out, "report.json"), JSON.stringify(report, null, 2))
await Bun.write(join(out, "report.md"), reportMarkdown(report))
console.log(reportMarkdown(report))
console.log(`Saved in ${out}`)
