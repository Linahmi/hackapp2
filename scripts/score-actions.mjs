// Compares the action ranking with hand-written expected orders, next to an oldest-first baseline.
// Free and offline.   bun run scripts/score-actions.mjs [folder]
import { rankActions } from "../lib/action-ranking"

const folder = process.argv[2] ?? "evals/actions"
const files = [...new Bun.Glob("*.json").scanSync(folder)].sort()
if (!files.length) throw new Error(`No scenarios in ${folder}`)

const isTimestamp = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/
const load = async (name) =>
  JSON.parse(await Bun.file(`${folder}/${name}`).text(), (_, v) => (typeof v === "string" && isTimestamp.test(v) ? new Date(v) : v))
// Expected orders name "kind:id"; real keys add the state that caused the action.
const matches = (expected, key) => key === expected || key.startsWith(`${expected}:`)

const total = {}
const count = (ranker, metric, ok) => {
  const cell = ((total[ranker] ??= {})[metric] ??= [0, 0])
  cell[0] += ok ? 1 : 0
  cell[1]++
}

for (const name of files) {
  const { expected, snapshot, today } = await load(name)
  const ranked = rankActions(snapshot, today)
  const sameSet = ranked.length === expected.length && expected.every((e) => ranked.some((a) => matches(e, a.key)))
  count("same actions", "all", sameSet)

  const orders = { ranking: ranked, "oldest first": [...ranked].sort((a, b) => a.since - b.since || (a.key < b.key ? -1 : 1)) }
  for (const [ranker, actions] of Object.entries(orders)) {
    const position = (e) => actions.findIndex((a) => matches(e, a.key))
    const top = position(expected[0]) === 0
    count(ranker, "top-1", top)
    let wrongPairs = 0
    // A missing action counts as a wrong pair.
    expected.forEach((first, i) =>
      expected.slice(i + 1).forEach((second) => {
        const ok = position(first) !== -1 && position(second) !== -1 && position(first) < position(second)
        count(ranker, "pairwise", ok)
        if (!ok) wrongPairs++
      }),
    )
    if (ranker === "ranking" && (!sameSet || !top || wrongPairs)) {
      console.log(`${name}\n  expected ${expected.join(", ")}\n  got      ${actions.map((a) => `${a.key} (${a.score})`).join(", ")}`)
    }
  }
}

console.log(`\n${files.length} scenarios`)
for (const [ranker, metrics] of Object.entries(total)) {
  console.log(`${ranker.padEnd(14)}${Object.entries(metrics).map(([m, [ok, n]]) => `${m} ${ok}/${n}`).join("   ")}`)
}
