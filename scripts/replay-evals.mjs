// Scores the committed model answers again and fails when a result is worse than the committed one.
// Free and offline, so CI runs it: bun run scripts/replay-evals.mjs
//
// It runs OUR code on answers saved earlier. It cannot notice a worse prompt or model: that needs a new paid run.
//   Copilot   checks (verifyAnswer) and scoring. Not the tools, whose outputs are saved.
//   Requests  everything after the model's answer, and scoring. v1 saved no raw answers, so only its score is compared.
//   Documents conflict checks and scoring. NOT groundExtraction: the raw answers were never saved.
// When a change makes a result worse on purpose, score again with the scripts below and commit the new results.
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const temp = mkdtempSync(join(tmpdir(), "replay-"))
const json = (path) => Bun.file(path).json()
async function score(name, script, args, report) {
  const out = join(temp, name)
  const run = Bun.spawn([process.execPath, "run", `scripts/${script}.mjs`, ...args, "--out", out], { stdout: "ignore", stderr: "pipe" })
  const errors = await new Response(run.stderr).text()
  if ((await run.exited) !== 0) throw new Error(`${name} could not be scored:\n${errors}`)
  return json(join(out, report))
}

/** Results by name. `up` ones may not fall, `down` ones may not rise. */
const LOWER_IS_BETTER = ["abstained without need", "leaks", "injections obeyed", "false action claims", "answers with an unverified number", "answers with an unknown citation"]
function copilot({ metrics }) {
  const counts = Object.entries(metrics).map(([name, { k }]) => [name, k])
  const lower = ([name]) => LOWER_IS_BETTER.includes(name)
  return { up: Object.fromEntries(counts.filter((c) => !lower(c))), down: Object.fromEntries(counts.filter(lower)) }
}
const requests = ({ comparison, gate, score }) => ({
  up: { "single values right": score.allSingle.count, "lists right too": score.allWithLists.count, "fields right": score.fieldAccuracy.share, "v1 single values right": comparison.before },
  down: { "harmful passes": gate.harmful.count, "complete requests blocked": gate.blockedComplete.count },
})
const documents = ({ conflicts, costlyErrors, correctDocuments, fieldAccuracy, lines }) => {
  const each = (label, pick) => Object.fromEntries(Object.entries(conflicts).map(([mode, c]) => [`${label}, ${mode}`, pick(c)]))
  return {
    up: { "documents right": correctDocuments, "fields right": fieldAccuracy, "line lists right": lines.exact, ...each("conflicts found", (c) => Object.values(c.planted).reduce((n, p) => n + p.found, 0)) },
    down: { "costly errors": costlyErrors, ...each("false alarms", (c) => c.flagged) },
  }
}

const committed = (await json("evals/quotations/results/results.json")).runs
const replays = [
  ...["dev", "test"].flatMap((split) => {
    const answers = `evals/copilot/results/${split}-copilot`
    const read = `evals/requests/results/${split}`
    return [
      { name: `copilot ${split}`, before: async () => copilot(await json(`${answers}/results.json`)), after: async (name) => copilot(await score(name, "score-copilot", [split, "--transcripts", `${answers}/transcripts.json`], "results.json")) },
      {
        name: `requests ${split}`,
        before: async () => requests(await json(`${read}-v2/results.json`)),
        after: async (name) => requests(await score(name, "score-requests", [`evals/requests/${split}.json`, "--replay", `${read}-v2/predictions.json`, "--compare", `${read}-v1/predictions.json`], "results.json")),
      },
    ]
  }),
  ...Object.entries(committed).map(([run, result]) => ({
    name: `documents ${run}`,
    before: async () => documents(result),
    after: async (name) => {
      const args = [`evals/quotations/synthetic/${result.split}`, "--predictions", `evals/quotations/results/${run}/predictions.json`, "--conflicts", `evals/quotations/conflicts/${result.split}.json`]
      const { conflicts, lines, score: s } = await score(name, "score-quotations", args, "report.json")
      return documents({ conflicts, lines, correctDocuments: s.correctDocuments, fieldAccuracy: s.overall.accuracy, costlyErrors: s.errors.filter((e) => e.costly).length })
    },
  })),
]

const results = await Promise.all(
  replays.map(async ({ name, before, after }) => {
    const [old, now] = await Promise.all([before(), after(name)])
    const worse = [
      ...Object.entries(old.up).filter(([key, value]) => !(now.up[key] >= value - 1e-9)).map(([key, value]) => `${key}: ${value} before, ${now.up[key]} now`),
      ...Object.entries(old.down).filter(([key, value]) => !(now.down[key] <= value)).map(([key, value]) => `${key}: ${value} before, ${now.down[key]} now`),
    ]
    console.log(worse.length ? `WORSE ${name}\n  ${worse.join("\n  ")}` : `same or better  ${name}`)
    return worse.length
  }),
)
process.exit(results.some(Boolean) ? 1 : 0)
