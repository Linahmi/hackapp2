// Compares ways of ordering the captured supplier results, using the committed signals and grades.
// Free, offline, no key.
//   bun run scripts/score-search.mjs                        dev requests
//   bun run scripts/score-search.mjs --split test           test requests: once per finished version
//   bun run scripts/score-search.mjs --second-grades <csv>  agreement between two graders, columns id,grade
//   bun run scripts/score-search.mjs --variant 3 [--split test]   query 3 before and after its new wording
//   add --json <file> to save the numbers
import { orderSuppliers, procurementRelevance, weightedScore } from "../lib/procurement-search"
import {
  bootstrapInterval,
  mean,
  ndcg,
  precisionAt,
  quadraticKappa,
  reciprocalRank,
  seededRandom,
} from "../lib/supplier-ranking"

const option = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const folder = "evals/search"
const readGrades = async (path) =>
  new Map(
    (await Bun.file(path).text())
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split(/[,;]/).map((cell) => cell.trim()))
      .filter(([id, grade]) => id && grade)
      .map(([id, grade]) => {
        if (!/^[0-3]$/.test(grade)) throw new Error(`${path}: grade "${grade}" of ${id} is not 0, 1, 2 or 3`)
        return [id, Number(grade)]
      }),
  )
const grades = await readGrades(`${folder}/grades.csv`)

const secondPath = option("--second-grades")
if (secondPath) {
  const second = [...(await readGrades(secondPath))]
  const unknown = second.filter(([id]) => !grades.has(id)).map(([id]) => id)
  if (unknown.length || !second.length) throw new Error(`No first grade for: ${unknown.join(", ") || "an empty file"}`)
  const pairs = second.map(([id, grade]) => [grades.get(id), grade])
  const share = (test) => `${pairs.filter(test).length}/${pairs.length}`
  const kappa = quadraticKappa(pairs)
  console.log(`quadratic-weighted kappa ${kappa === null ? "undefined (no variation)" : kappa.toFixed(2)}`)
  console.log(`same grade ${share(([a, b]) => a === b)}, within one ${share(([a, b]) => Math.abs(a - b) <= 1)}`)
  console.log(`same side of "worth contacting" (2 or more) ${share(([a, b]) => a >= 2 === b >= 2)}`)
  console.log("first grade (rows) by second grade (columns)")
  for (const a of [0, 1, 2, 3]) console.log(`  ${a}: ${[0, 1, 2, 3].map((b) => pairs.filter((p) => p[0] === a && p[1] === b).length).join("  ")}`)
  process.exit(0)
}

const split = option("--split") ?? "dev"
const requests = (await Bun.file(`${folder}/requests.json`).json()).filter((r) => r.split === split)
if (!requests.length) throw new Error(`No requests in split ${split}`)
const readCandidates = async (name) =>
  (await Bun.file(`${folder}/${name}.json`).json()).map((c) => {
    if (!grades.has(c.id)) throw new Error(`No grade for ${c.id}`)
    return { ...c, grade: grades.get(c.id) }
  })
const candidates = await readCandidates("candidates")

const relevant = (c) => procurementRelevance({ metrics: c.signals })
const byScore = (score) => (pool) => pool.map((c) => [score(c), c]).sort((a, b) => b[0] - a[0]).map(([, c]) => c)
// The app's own ordering, with another score: relevant pages first, one page per company.
const appOrder = (score) => (pool) =>
  orderSuppliers(pool.map((c) => ({ c, metrics: c.signals, score: score(c) })), ({ c }) => c.supplier).map(({ c }) => c)
const onePerCompany = (order) => (pool) => order(pool).filter((c, i, list) => list.findIndex((o) => o.supplier === c.supplier) === i)
const signalNames = Object.keys(candidates[0].signals)
// Rounded like the app, so that ties fall the same way.
const app = (signals, exaScore) => Math.round(Number(weightedScore(signals, exaScore ?? undefined).toFixed(2)) * 100)
const rankFusion = (c) => c.appearances.reduce((sum, [, rank]) => sum + 1 / (60 + rank), 0)
const bestRank = (c) => -Math.min(...c.appearances.map(([, rank]) => rank))

const rankers = {
  app: appOrder((c) => app(c.signals, c.exaScore)),
  "app before this work": (pool) => byScore((c) => c.previous.score)(pool.filter((c) => c.previous.kept)),
  "app, weak pages dropped": (pool) => appOrder((c) => app(c.signals, c.exaScore))(pool.filter(relevant)),
  "Exa order (rank fusion)": byScore(rankFusion),
  "Exa order (best rank)": byScore(bestRank),
  "Exa fusion, one per company": onePerCompany(byScore(rankFusion)),
  "resource fit only": appOrder((c) => c.signals.resourceFit),
  "equal weights": appOrder((c) => mean(Object.values(c.signals))),
  ...Object.fromEntries(
    signalNames.map((name) => [`app without ${name}`, appOrder((c) => app({ ...c.signals, [name]: 0 }, c.exaScore))]),
  ),
}

const metrics = {
  "NDCG@8": (ranked, pool) => ndcg(ranked, pool, 8),
  "NDCG@3": (ranked, pool) => ndcg(ranked, pool, 3),
  "P@3": (ranked) => precisionAt(ranked, 3),
  MRR: (ranked) => reciprocalRank(ranked),
}
const summary = (values) => ({ mean: mean(values), interval: bootstrapInterval(values) })
const show = ({ mean: m, interval: [low, high] }, sign = "") =>
  `${sign && m >= 0 ? sign : ""}${m.toFixed(3)} [${low.toFixed(2)}, ${high.toFixed(2)}]`.padEnd(23)
const names = Object.keys(metrics)

const variant = Number(option("--variant"))
if (variant) {
  const replaced = await readCandidates(`candidates-variant-${variant}`)
  const both = requests.filter((r) => replaced.some((c) => c.request === r.id))
  const inBoth = (list) => list.filter((c) => both.some((r) => r.id === c.request))
  const versions = { before: inBoth(candidates), after: inBoth(replaced) }
  const from = (v) => (c) => c.appearances.some(([found]) => found === v)
  const describe = (list) => ({
    pages: list.length,
    meanGrade: list.length ? mean(list.map((c) => c.grade)) : null,
    useless: list.filter((c) => c.grade === 0).length,
    good: list.filter((c) => c.grade >= 2).length,
  })
  const isIt = (c) => requests.find((r) => r.id === c.request).category === "it"
  const queries = Object.fromEntries(
    Object.entries(versions).map(([version, list]) => {
      const others = new Set(list.filter((c) => c.appearances.some(([v]) => v !== variant)).map((c) => c.request + c.supplier))
      const own = list.filter((c) => from(variant)(c) && c.grade >= 2).map((c) => c.request + c.supplier)
      const byVariant = [1, 2, 3, 4].map((v) => {
        const found = list.filter(from(v))
        return { variant: v, all: describe(found), it: describe(found.filter(isIt)), other: describe(found.filter((c) => !isIt(c))) }
      })
      return [version, { byVariant, goodCompaniesOnlyHere: new Set(own.filter((key) => !others.has(key))).size }]
    }),
  )
  // Both versions are measured against the best order of everything either of them found.
  const values = Object.fromEntries(
    Object.entries(versions).map(([version, list]) => [
      version,
      Object.fromEntries(
        names.map((n) => [
          n,
          both.map((r) => {
            const ofRequest = (c) => c.request === r.id
            const shared = [...versions.before, ...versions.after].filter(ofRequest)
            return metrics[n](rankers.app(list.filter(ofRequest)).slice(0, 8), shared)
          }),
        ]),
      ),
    ]),
  )
  const results = {
    before: Object.fromEntries(names.map((n) => [n, summary(values.before[n])])),
    after: Object.fromEntries(names.map((n) => [n, summary(values.after[n])])),
    difference: Object.fromEntries(names.map((n) => [n, summary(values.after[n].map((v, i) => v - values.before[n][i]))])),
  }
  console.log(`${split}: ${both.length} requests captured with both wordings of query ${variant}, AI grades, one shared pool\n`)
  console.log(`${"".padEnd(12)}${names.map((n) => n.padEnd(23)).join("")}`)
  for (const [row, r] of Object.entries(results))
    console.log(`${row.padEnd(12)}${names.map((n) => show(r[n], row === "difference" ? "+" : "")).join("")}`)
  const line = (d) => `grade ${d.meanGrade?.toFixed(2)}, ${d.useless} useless of ${d.pages}`
  for (const [version, { byVariant, goodCompaniesOnlyHere }] of Object.entries(queries)) {
    console.log(`\n${version}: ${goodCompaniesOnlyHere} good companies found by query ${variant} alone`)
    for (const q of byVariant) console.log(`  query ${q.variant}: ${line(q.all)} | IT ${line(q.it)} | other ${line(q.other)}`)
  }
  if (option("--json")) {
    const saved = { split, variant, requests: both.map((r) => r.id), grades: "AI-graded", results, queries, perRequest: values }
    await Bun.write(option("--json"), `${JSON.stringify(saved, null, 1)}\n`)
  }
  process.exit(0)
}

const pools = requests.map((r) => candidates.filter((c) => c.request === r.id))
const evaluate = (order) =>
  Object.fromEntries(Object.entries(metrics).map(([name, metric]) => [name, pools.map((pool) => metric(order(pool).slice(0, 8), pool))]))

const random = seededRandom(7)
const shuffles = Array.from({ length: 200 }, () => evaluate(byScore(() => random())))
const perRequest = {
  ...Object.fromEntries(Object.entries(rankers).map(([name, order]) => [name, evaluate(order)])),
  "random (mean of 200)": Object.fromEntries(
    Object.keys(metrics).map((m) => [m, pools.map((_, i) => mean(shuffles.map((s) => s[m][i])))]),
  ),
}

const results = {}
console.log(`${split}: ${requests.length} requests, ${pools.flat().length} pages, AI grades, mean and 95% bootstrap interval over requests\n`)
console.log(`${"".padEnd(30)}${names.map((n) => n.padEnd(23)).join("")}`)
for (const [ranker, values] of Object.entries(perRequest)) {
  results[ranker] = Object.fromEntries(names.map((n) => [n, summary(values[n])]))
  console.log(`${ranker.padEnd(30)}${names.map((n) => show(results[ranker][n])).join("")}`)
}

console.log("\npaired difference to the app")
const differences = {}
for (const [ranker, values] of Object.entries(perRequest)) {
  if (ranker === "app") continue
  differences[ranker] = Object.fromEntries(names.map((n) => [n, summary(values[n].map((v, i) => v - perRequest.app[n][i]))]))
  console.log(`${ranker.padEnd(30)}${names.map((n) => show(differences[ranker][n], "+")).join("")}`)
}

const all = pools.flat()
const count = (list, test) => ({ n: list.length, count: list.filter(test).length })
const weak = {
  goodDemoted: count(all.filter((c) => c.grade >= 2), (c) => !relevant(c)),
  uselessDemoted: count(all.filter((c) => c.grade === 0), (c) => !relevant(c)),
}
console.log(`\nweak evidence, shown last: ${weak.goodDemoted.count} of ${weak.goodDemoted.n} pages graded 2 or 3, and ${weak.uselessDemoted.count} of ${weak.uselessDemoted.n} graded 0`)
const variants = [1, 2, 3, 4].map((v) => {
  const found = all.filter((c) => c.appearances.some(([variant]) => variant === v))
  return { variant: v, pages: found.length, meanGrade: mean(found.map((c) => c.grade)), useless: found.filter((c) => c.grade === 0).length }
})
for (const v of variants) console.log(`query variant ${v.variant}: mean grade ${v.meanGrade.toFixed(2)}, ${v.useless} useless of ${v.pages} pages`)

if (option("--json")) {
  const saved = { split, requests: requests.map((r) => r.id), grades: "AI-graded", results, differences, weak, variants, perRequest }
  await Bun.write(option("--json"), `${JSON.stringify(saved, null, 1)}\n`)
}
