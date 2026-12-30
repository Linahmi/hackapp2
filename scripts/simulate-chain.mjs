// The whole-chain simulation of evals/chain/PROTOCOL.md. Free and offline, one process per scenario.
//   bun run scripts/simulate-chain.mjs choose   picks the best simple rule on days of their own
//   bun run scripts/simulate-chain.mjs test     compares all systems in all scenarios, 2 to 3 minutes
//   bun run scripts/simulate-chain.mjs after    a simpler system, added after the test had been seen
import { afterwards, bestCost, randomFrom, scenarios, SIMPLE_RULES, simulateDay, systems } from "../evals/chain/simulate"

const FOLDER = "evals/chain"
const STEPS = Array.from({ length: 21 }, (_, i) => i / 20)
const MAIN = STEPS.indexOf(0.25)
const [mode, scenario] = process.argv.slice(2)
const round = (n, digits = 5) => Number(n.toFixed(digits))
const sum = (list) => list.reduce((a, b) => a + b, 0)

/** For each system: its curve, its requests with the best award, and its regret per day at the main measure. */
function measure(names, days) {
  const best = days.map(bestCost)
  const total = sum(best)
  const rows = Object.fromEntries(names.map((name) => {
    const curve = STEPS.map(() => 0)
    const hits = STEPS.map(() => 0)
    const main = days.map((day) => {
      const outcome = (systems[name] ?? afterwards[name])(day)
      const at = STEPS.map((share) => Math.round(share * (outcome.regrets.length - 1)))
      at.forEach((n, i) => {
        curve[i] += outcome.regrets[n]
        hits[i] += outcome.hits[n]
      })
      return outcome.regrets[at[MAIN]]
    })
    return [name, { main, curve: curve.map((r) => round(r / total)), bestAwarded: hits.map((h) => round(h / days.length / 6, 4)) }]
  }))
  return { best, rows }
}

/** Mean paired difference in the main measure, with a 95% interval from resampled days. */
function difference(a, b, best) {
  const { uniform } = randomFrom(11)
  const gaps = a.map((x, i) => x - b[i])
  const draws = Array.from({ length: 2000 }, () => {
    let [gap, cost] = [0, 0]
    for (let n = 0; n < gaps.length; n++) {
      const i = Math.floor(uniform() * gaps.length)
      gap += gaps[i]
      cost += best[i]
    }
    return gap / cost
  }).sort((x, y) => x - y)
  return { difference: round(sum(gaps) / sum(best)), low: round(draws[49]), high: round(draws[1949]) }
}

if (mode === "choose") {
  const { rows } = measure(SIMPLE_RULES, Array.from({ length: 1000 }, (_, i) => simulateDay(1_000_000 + i, {})))
  const scores = Object.fromEntries(SIMPLE_RULES.map((name) => [name, rows[name].curve[MAIN]]))
  const chosen = SIMPLE_RULES.reduce((a, b) => (scores[b] < scores[a] ? b : a))
  await Bun.write(`${FOLDER}/chosen-rule.json`, JSON.stringify({ data: "simulated", days: 1000, chosen, scores }, null, 1) + "\n")
  console.log(scores, chosen)
} else if (mode === "scenario") {
  const { chosen } = await Bun.file(`${FOLDER}/chosen-rule.json`).json()
  const { best, rows } = measure(Object.keys(systems), Array.from({ length: 3000 }, (_, i) => simulateDay(2_000_000 + i, scenarios[scenario])))
  const against = (name) => difference(rows["full chain"].main, rows[name].main, best)
  const others = [chosen, "today's order", "least confident first", "chain without confidence", "chain without shrinkage", "chain without both"]
  console.log(JSON.stringify({
    systems: Object.fromEntries(Object.entries(rows).map(([name, { curve, bestAwarded }]) => [name, { regret: curve, bestAwarded }])),
    "full chain minus": Object.fromEntries([...new Set(others)].map((name) => [name, against(name)])),
  }))
} else if (mode === "test") {
  const { chosen } = await Bun.file(`${FOLDER}/chosen-rule.json`).json()
  const names = Object.keys(scenarios)
  const results = {}
  // Half of the processor's threads, so the computer stays usable.
  const workers = Math.max(1, Math.floor(navigator.hardwareConcurrency / 2))
  await Promise.all(Array.from({ length: workers }, async () => {
    for (let name = names.shift(); name; name = names.shift()) {
      const run = Bun.spawn(["bun", "run", import.meta.path, "scenario", name], { stdout: "pipe", stderr: "inherit" })
      const output = await new Response(run.stdout).text()
      if (await run.exited) throw new Error(`Scenario failed: ${name}`)
      results[name] = JSON.parse(output)
    }
  }))
  const ordered = Object.fromEntries(Object.keys(scenarios).map((name) => [name, results[name]]))
  const base = ordered["base case"]
  const gain = base["full chain minus"][chosen]
  const regretOf = (name) => ordered[name].systems[chosen].regret[MAIN]
  const helps = gain.high < 0 && -gain.difference >= 0.1 * regretOf("base case")
  const harmed = Object.keys(scenarios).slice(1).filter((name) => {
    const { difference: d, low } = ordered[name]["full chain minus"][chosen]
    return low > 0 && d > 0.1 * regretOf(name)
  })
  const target = (goal) => Object.fromEntries(Object.entries(base.systems).map(([name, { regret }]) => [name, STEPS.find((_, i) => regret[i] <= goal) ?? null]))
  const decision = {
    opponent: chosen,
    "1. better in the base case, by at least 10%": helps,
    "2. scenarios where it is worse by more than 10%": harmed,
    answer: !helps ? "keep the simple rule" : harmed.length ? "only while the confidence can be trusted" : "passing doubt helps",
    "parts worth keeping": Object.fromEntries(["confidence", "shrinkage"].map((part) => [part, base["full chain minus"][`chain without ${part}`].high < 0])),
  }
  const effort = {
    "share checked to come within 10% of what checking everything leaves": target(1.1 * base.systems["full chain"].regret.at(-1)),
    "share checked to halve the regret of no checks": target(base.systems["no checks"].regret[0] / 2),
  }
  await Bun.write(`${FOLDER}/results.json`, JSON.stringify({ data: "simulated", days: 3000, "share of documents checked": STEPS, decision, effort, scenarios: ordered }, null, 1) + "\n")
  const percent = (n) => `${(n * 100).toFixed(2)}%`
  console.table(Object.fromEntries(Object.entries(base.systems).map(([name, { regret, bestAwarded }]) => [name, { ...Object.fromEntries([0, 0.1, 0.25, 0.5, 1].map((s) => [`${s * 100}% checked`, percent(regret[STEPS.indexOf(s)])])), "best awarded at 25%": percent(bestAwarded[MAIN]) }])))
  console.table(Object.fromEntries(Object.entries(ordered).map(([name, r]) => {
    const d = r["full chain minus"][chosen]
    return [name, { [chosen]: percent(r.systems[chosen].regret[MAIN]), chain: percent(r.systems["full chain"].regret[MAIN]), difference: `${percent(d.difference)} [${percent(d.low)}, ${percent(d.high)}]` }]
  })))
  console.log(JSON.stringify({ decision, effort, "base case, full chain minus": base["full chain minus"] }, null, 1))
} else if (mode === "after") {
  const [simple] = Object.keys(afterwards)
  const results = Object.fromEntries(Object.entries(scenarios).map(([name, scenario]) => {
    const { best, rows } = measure([simple, "full chain"], Array.from({ length: 3000 }, (_, i) => simulateDay(2_000_000 + i, scenario)))
    return [name, { [simple]: rows[simple].curve, "full chain": rows["full chain"].curve, "full chain minus it": difference(rows["full chain"].main, rows[simple].main, best) }]
  }))
  await Bun.write(`${FOLDER}/results-after.json`, JSON.stringify({ data: "simulated, chosen after seeing the test", days: 3000, "share of documents checked": STEPS, scenarios: results }, null, 1) + "\n")
  console.log(JSON.stringify(results, null, 0).replaceAll('},"', '},\n"'))
} else throw new Error("Usage: simulate-chain.mjs <choose|test|after>")
