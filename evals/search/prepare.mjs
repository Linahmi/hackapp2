// Free and offline. Turns the private captures into what may be committed (signals, ranks, hashes)
// and into a private grading sheet, in an order that says nothing about any score or rank.
//   bun run evals/search/prepare.mjs
//   bun run evals/search/prepare.mjs --variant 3    the same searches with query 3 replaced by its new capture
import { createHash } from "node:crypto"
import { procurementRelevance, scoreResult } from "../../lib/procurement-search"
import { supplierKey } from "../../lib/supplier-ranking"

const here = import.meta.dir
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12)
const clip = (text, n) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, n)
const before = new Map((await Bun.file(`${here}/candidates.json`).json().catch(() => [])).map((c) => [c.id, c]))
const variant = process.argv[2] === "--variant" ? Number(process.argv[3]) : undefined
const candidates = []
const sheet = []

for (const { id: requestId, request } of await Bun.file(`${here}/requests.json`).json()) {
  const { searches } = await Bun.file(`${here}/private/raw/${requestId}.json`).json()
  if (variant) {
    const file = Bun.file(`${here}/private/raw-variant-${variant}/${requestId}.json`)
    if (!(await file.exists())) {
      console.log(`${requestId}: not captured again, left out`)
      continue
    }
    searches[variant - 1] = (await file.json()).searches[0]
  }
  const byUrl = new Map()
  searches.forEach(({ results }, variant) =>
    results.forEach((page, rank) => {
      const url = page.url.replace(/\/$/, "")
      const entry = byUrl.get(url) ?? { appearances: [], pages: [] }
      entry.appearances.push([variant + 1, rank + 1])
      entry.pages.push(page)
      byUrl.set(url, entry)
    }),
  )
  for (const [url, { appearances, pages }] of byUrl) {
    // Like the app: the best scoring copy of a page stands for it.
    const scored = pages.map((page) => scoreResult(page, request, [])).reduce((a, b) => (b.score > a.score ? b : a))
    const id = hash(`${requestId} ${url}`)
    const supplier = supplierKey(url)
    candidates.push({
      request: requestId,
      id,
      domain: scored.domain,
      supplier: hash(supplier),
      appearances, // [query variant, rank], both from 1
      exaScore: pages[0].score ?? null,
      score: scored.score,
      relevant: procurementRelevance(scored),
      previous: before.get(id)?.previous, // score and filter of the version before this benchmark, frozen
      signals: scored.metrics,
    })
    const longest = pages.map((page) => page.summary ?? "").sort((a, b) => b.length - a.length)[0]
    sheet.push({
      requestId,
      request,
      id,
      text: [
        `### ${id}`,
        `${pages[0].title}\n${url}`,
        `SUMMARY ${clip(longest, 900)}`,
        `EXCERPT ${clip(pages[0].highlights?.join(" … "), 450)}`,
        `PAGE ${clip(pages[0].text, 350)}`,
        `SUBPAGES ${(pages[0].subpages ?? []).map((s) => s.url).join(" ")}`,
      ].join("\n"),
    })
  }
}

const save = (name) => Bun.write(`${here}/${name}`, `[\n${candidates.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`)
sheet.sort((a, b) => (a.id < b.id ? -1 : 1)) // hash order: a repeatable shuffle
if (variant) {
  // Pages that already have a grade are mixed in: they hide which pages are new and show whether the grader agrees.
  const graded = new Set((await Bun.file(`${here}/grades.csv`).text()).split(/\r?\n/).map((line) => line.split(",")[0]))
  const fresh = sheet.filter((s) => !graded.has(s.id))
  const known = sheet.filter((s) => graded.has(s.id)).sort((a, b) => (hash(`check ${a.id}`) < hash(`check ${b.id}`) ? -1 : 1))
  const mixed = [...fresh, ...known.slice(0, 20)].sort((a, b) => (a.id < b.id ? -1 : 1))
  await Bun.write(
    `${here}/private/variant-${variant}-sheet.md`,
    `${mixed.map((s) => `REQUEST ${JSON.stringify(s.request)}\n${s.text}`).join("\n\n")}\n`,
  )
  await save(`candidates-variant-${variant}.json`)
  console.log(`${candidates.length} pages, ${fresh.length} without a grade, ${mixed.length} on the sheet`)
  process.exit(0)
}
const requests = await Bun.file(`${here}/requests.json`).json()
for (const { id, request } of requests) {
  const items = sheet.filter((s) => s.requestId === id)
  await Bun.write(`${here}/private/sheets/${id}.md`, `# ${id}\n${JSON.stringify(request)}\n\n${items.map((s) => s.text).join("\n\n")}\n`)
}
// A fifth of the pages, chosen by hash, for a second grader.
const sample = [...sheet].sort((a, b) => (hash(`second ${a.id}`) < hash(`second ${b.id}`) ? -1 : 1)).slice(0, Math.round(sheet.length / 5))
await Bun.write(`${here}/private/second-sample.md`, `${sample.map((s) => `REQUEST ${JSON.stringify(s.request)}\n${s.text}`).join("\n\n")}\n`)
await Bun.write(`${here}/private/second-grades.csv`, `id,grade\n${sample.map((s) => `${s.id},`).join("\n")}\n`)
await save("candidates.json")
console.log(`${candidates.length} pages, ${sample.length} in the second sample`)
