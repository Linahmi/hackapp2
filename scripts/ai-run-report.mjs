// Reports failures, fallbacks, time, tokens, cost and check results per AI task.
// Free and offline: it reads a JSON file and never connects to a database.
//   bun run scripts/ai-run-report.mjs <runs.json>
// docs/SETUP.md has the query that writes the file.
import { aiRunMarkdown, buildAiRunReport } from "../lib/ai-run-report"

const file = process.argv[2]
if (!file) throw new Error("Usage: bun run scripts/ai-run-report.mjs <runs.json>")
console.log(aiRunMarkdown(buildAiRunReport(await Bun.file(file).json())))
