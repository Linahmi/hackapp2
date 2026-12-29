// PAID: captures raw Exa results once per request, with the app's own queries and settings.
//   EXA_API_KEY=... bun run evals/search/capture.mjs [--variant 3] [request id ...]
// With --variant, only that query of the four is sent, and saved apart from the full captures.
// Raw pages are third-party text: they stay in private/, which git ignores.
import { appendFile, mkdir, readFile } from "node:fs/promises"
import Exa from "exa-js"
import { fetchCandidates } from "../../lib/procurement-search"

const BUDGET = 80 // searches in total, failures included
const dir = `${import.meta.dir}/private`
const ledger = `${dir}/ledger.jsonl`
const only = process.argv.slice(2)
const variant = only[0] === "--variant" ? Number(only.splice(0, 2)[1]) : undefined
if (variant !== undefined && ![1, 2, 3, 4].includes(variant)) throw new Error("--variant takes 1, 2, 3 or 4")
const raw = variant ? `${dir}/raw-variant-${variant}` : `${dir}/raw`
const cost = variant ? 1 : 4
await mkdir(raw, { recursive: true })

// The app sends its four queries in order: the unwanted ones are refused here, before the network.
let call = 0
const search = Exa.prototype.search
if (variant)
  Exa.prototype.search = function (...args) {
    return (call++ % 4) + 1 === variant ? search.apply(this, args) : Promise.reject(new Error("not requested"))
  }

for (const { id, request } of await Bun.file(`${import.meta.dir}/requests.json`).json()) {
  const out = `${raw}/${id}.json`
  if ((only.length && !only.includes(id)) || (await Bun.file(out).exists())) continue
  const lines = (await readFile(ledger, "utf8").catch(() => "")).split("\n").filter(Boolean)
  const used = lines.reduce((n, line) => n + JSON.parse(line).searches, 0)
  if (used + cost > BUDGET) throw new Error(`Search budget reached: ${used} of ${BUDGET}`)
  // Written before the call, so that a crash still counts.
  await appendFile(ledger, `${JSON.stringify({ id, searches: cost, variant, at: new Date() })}\n`)
  const { queryVariants, searchResponses } = await fetchCandidates(request, undefined, process.env.EXA_API_KEY)
  const sent = searchResponses.map((r, i) => ({ ...r, query: queryVariants[i] })).filter((_, i) => !variant || i + 1 === variant)
  const failures = sent.filter((r) => r.status === "rejected").map((r) => String(r.reason))
  if (failures.length) {
    console.error(`${id}: ${failures.length} of ${cost} searches failed: ${failures.join(" | ")}`)
    process.exitCode = 1
    continue
  }
  const searches = sent.map((r) => ({ query: r.query, results: r.value.results }))
  await Bun.write(out, JSON.stringify({ id, capturedAt: new Date(), searches }))
  console.log(id, searches.map((s) => s.results.length).join("+"), `searches used ${used + cost}`)
}
