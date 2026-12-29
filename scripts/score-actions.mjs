// Compares the action ranking with hand-written expected orders and grades, next to simple baselines.
// Free, offline and deterministic. Writes results.json next to the scenarios.   bun run scripts/score-actions.mjs [folder]
import { RANKER_VERSION, rankActions, WEIGHTS } from "../lib/action-ranking"
import { checkExplanation, corruptedCopies } from "../lib/action-ranking-faithfulness"

const RANDOM_SEEDS = 1000
const folder = process.argv[2] ?? "evals/actions"
const files = [...new Bun.Glob("*.json").scanSync(folder)].filter((name) => name !== "results.json").sort()
if (!files.length) throw new Error(`No scenarios in ${folder}`)

const isTimestamp = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/
const load = async (name) =>
  JSON.parse(await Bun.file(`${folder}/${name}`).text(), (_, v) => (typeof v === "string" && isTimestamp.test(v) ? new Date(v) : v))
// Expected orders name "kind:id"; real keys add the state that caused the action.
const matches = (expected, key) => key === expected || key.startsWith(`${expected}:`)
const round = (n) => Math.round(n * 1000) / 1000
const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length

// ── Orders of the same actions ──

const oldestFirst = (a, b) => a.since - b.since || (a.key < b.key ? -1 : 1)
const share = (action, name) => action.factors.find((f) => f.name === name).share
const weighted = (weights) => (actions) => {
  const score = (a) => Object.entries(weights).reduce((sum, [name, w]) => sum + Math.round(share(a, name) * w), 0)
  return [...actions].sort((a, b) => score(b) - score(a) || oldestFirst(a, b))
}
function shuffled(actions, seed) {
  const list = [...actions]
  let state = seed
  const random = () => {
    // mulberry32
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
const rankers = {
  ranking: (actions) => actions,
  "oldest first": (actions) => [...actions].sort(oldestFirst),
  "highest value first": (actions) => [...actions].sort((a, b) => share(b, "money") - share(a, "money") || oldestFirst(a, b)),
  "no money": weighted({ ...WEIGHTS, money: 0 }),
  "no urgency": weighted({ ...WEIGHTS, urgency: 0 }),
  "no blocking": weighted({ ...WEIGHTS, blocking: 0 }),
  // The highest value each metric can reach: P@3 stays below 1 when fewer than 3 actions matter this week.
  "expected order": (actions, { expected }) => expected.flatMap((e) => actions.filter((a) => matches(e, a.key))),
}

// ── Metrics ──

function metrics(actions, { expected, grades }) {
  const grade = (a) => grades[expected.findIndex((e) => matches(e, a.key))] ?? 0
  const position = (e) => actions.findIndex((a) => matches(e, a.key))
  const dcg = (list) => list.slice(0, 5).reduce((sum, g, i) => sum + (2 ** g - 1) / Math.log2(i + 2), 0)
  // A missing action counts as a wrong pair.
  const pairs = expected.flatMap((first, i) =>
    expected.slice(i + 1).map((second) => position(first) !== -1 && position(second) !== -1 && position(first) < position(second)),
  )
  const first = position(expected[0])
  return {
    "NDCG@5": dcg(actions.map(grade)) / dcg([...grades].sort((a, b) => b - a)),
    MRR: first === -1 ? 0 : 1 / (first + 1),
    "P@3": actions.slice(0, 3).filter((a) => grade(a) >= 2).length / Math.min(3, expected.length),
    "top-1": first === 0 ? 1 : 0,
    pairwise: [pairs.filter(Boolean).length, pairs.length],
  }
}
/** Every metric is a mean over scenarios, except pairwise, which pools all pairs. */
function summary(rows) {
  const names = Object.keys(rows[0]).filter((name) => name !== "pairwise")
  const [ok, n] = [0, 1].map((i) => rows.reduce((sum, row) => sum + row.pairwise[i], 0))
  return { ...Object.fromEntries(names.map((name) => [name, round(mean(rows.map((row) => row[name])))])), pairwise: round(ok / n) }
}

// ── Run ──

const scenarios = []
const faithfulness = { actions: 0, claims: 0, unsupported: 0, corrupted: 0, caught: 0 }
for (const name of files) {
  const { expected, grades, snapshot, today } = await load(name)
  if (grades?.length !== expected.length) throw new Error(`${name}: one grade per expected action is needed`)
  const ranked = rankActions(snapshot, today)
  scenarios.push({ name, expected, grades, ranked, sameActions: ranked.length === expected.length && expected.every((e) => ranked.some((a) => matches(e, a.key))) })

  for (const action of ranked) {
    const { claims, problems } = checkExplanation(action, snapshot, today)
    faithfulness.actions++
    faithfulness.claims += claims
    faithfulness.unsupported += problems.length
    problems.forEach((p) => console.log(`${name}: ${action.key}: ${p}`))
    const wrong = corruptedCopies(action)
    faithfulness.corrupted += wrong.length
    faithfulness.caught += wrong.filter((copy) => checkExplanation(copy, snapshot, today).problems.length > 0).length
  }
}

// With one action every order is right, so those scenarios only test the detection.
const ordered = scenarios.filter((s) => s.expected.length > 1)
const results = Object.fromEntries(Object.entries(rankers).map(([name, order]) => [name, summary(ordered.map((s) => metrics(order(s.ranked, s), s)))]))
const randomRuns = Array.from({ length: RANDOM_SEEDS }, (_, seed) => summary(ordered.map((s, i) => metrics(shuffled(s.ranked, seed * 1000 + i), s))))
results[`random, ${RANDOM_SEEDS} seeds`] = Object.fromEntries(Object.keys(randomRuns[0]).map((metric) => [metric, round(mean(randomRuns.map((run) => run[metric])))]))

// Every combination of each weight at 80%, 100% and 120%, without the unchanged one.
const steps = [0.8, 1, 1.2]
const variants = steps
  .flatMap((m) => steps.flatMap((u) => steps.map((b) => [m, u, b])))
  .filter((v) => v.some((step) => step !== 1))
  .map(([m, u, b]) => ({ money: WEIGHTS.money * m, urgency: WEIGHTS.urgency * u, blocking: WEIGHTS.blocking * b }))
const changes = ordered.map((s) => ({ name: s.name, changed: variants.filter((w) => weighted(w)(s.ranked)[0].key !== s.ranked[0].key).length }))
const sensitivity = {
  variants: variants.length,
  comparisons: variants.length * ordered.length,
  top1Changed: changes.reduce((sum, c) => sum + c.changed, 0),
  byScenario: Object.fromEntries(changes.filter((c) => c.changed).map((c) => [c.name, c.changed])),
}

const failures = ordered
  .filter((s) => {
    const { pairwise } = metrics(s.ranked, s)
    return pairwise[0] < pairwise[1]
  })
  .concat(scenarios.filter((s) => s.expected.length === 1 && !s.sameActions))
  .map(({ name, expected, ranked }) => ({ name, expected, got: ranked.map((a) => `${a.key} (${a.score})`) }))

const report = {
  data: "synthetic scenarios; an AI wrote the expected orders and the grades",
  rankerVersion: RANKER_VERSION,
  weights: WEIGHTS,
  scenarios: scenarios.length,
  scenariosWithAnOrder: ordered.length,
  pairs: ordered.reduce((sum, s) => sum + (s.expected.length * (s.expected.length - 1)) / 2, 0),
  sameActions: scenarios.filter((s) => s.sameActions).length,
  results,
  sensitivity,
  faithfulness,
  failures,
}
await Bun.write(`${folder}/results.json`, `${JSON.stringify(report, null, 2)}\n`)

for (const { name, expected, got } of failures) console.log(`${name}\n  expected ${expected.join(", ")}\n  got      ${got.join(", ")}`)
console.log(`\n${scenarios.length} scenarios, right set of actions in ${report.sameActions}. Order metrics: ${ordered.length} scenarios with 2 or more actions, ${report.pairs} pairs.\n`)
const columns = Object.keys(results.ranking)
console.log("".padEnd(22) + columns.map((c) => c.padStart(9)).join(""))
for (const [name, row] of Object.entries(results)) console.log(name.padEnd(22) + columns.map((c) => row[c].toFixed(3).padStart(9)).join(""))
console.log(`\nWeights ±20%: the first action changed in ${sensitivity.top1Changed} of ${sensitivity.comparisons} runs.`)
console.log(`Explanations: ${faithfulness.unsupported} of ${faithfulness.claims} claims unsupported in ${faithfulness.actions} actions; ${faithfulness.caught} of ${faithfulness.corrupted} corrupted copies caught.`)
