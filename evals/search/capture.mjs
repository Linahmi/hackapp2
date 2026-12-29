// PAID: captures raw Exa results once per request, with the app's own queries and settings.
//   EXA_API_KEY=... bun run evals/search/capture.mjs [request id ...]
// Raw pages are third-party text: they stay in private/, which git ignores.
import { appendFile, mkdir, readFile } from "node:fs/promises"
import { fetchCandidates } from "../../lib/procurement-search"

const BUDGET = 80 // searches in total, failures included
const dir = `${import.meta.dir}/private`
const ledger = `${dir}/ledger.jsonl`
await mkdir(`${dir}/raw`, { recursive: true })

const only = process.argv.slice(2)
for (const { id, request } of await Bun.file(`${import.meta.dir}/requests.json`).json()) {
  const out = `${dir}/raw/${id}.json`
  if ((only.length && !only.includes(id)) || (await Bun.file(out).exists())) continue
  const lines = (await readFile(ledger, "utf8").catch(() => "")).split("\n").filter(Boolean)
  const used = lines.reduce((n, line) => n + JSON.parse(line).searches, 0)
  if (used + 4 > BUDGET) throw new Error(`Search budget reached: ${used} of ${BUDGET}`)
  // Written before the call, so that a crash still counts.
  await appendFile(ledger, `${JSON.stringify({ id, searches: 4, at: new Date() })}\n`)
  const { queryVariants, searchResponses } = await fetchCandidates(request, undefined, process.env.EXA_API_KEY)
  const failures = searchResponses.filter((r) => r.status === "rejected").map((r) => String(r.reason))
  if (failures.length) throw new Error(`${id}: ${failures.length} of 4 searches failed: ${failures.join(" | ")}`)
  const searches = searchResponses.map((r, i) => ({ query: queryVariants[i], results: r.value.results }))
  await Bun.write(out, JSON.stringify({ id, capturedAt: new Date(), searches }))
  console.log(id, searches.map((s) => s.results.length).join("+"), `searches used ${used + 4}`)
}
