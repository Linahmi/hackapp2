// Reports how often each kind of action, and each list position, was accepted.
// Free and offline: it reads a JSON file and never connects to a database.
//   bun run scripts/feedback-report.mjs <events.json>
// The file is an array of audit_event rows, as this query returns them:
//   select type, metadata, created_at as "createdAt" from audit_event
//   where type in ('actions_shown', 'action_accepted', 'action_dismissed')
import { buildFeedbackReport, feedbackMarkdown } from "../lib/feedback-report"

const file = process.argv[2]
if (!file) throw new Error("Usage: bun run scripts/feedback-report.mjs <events.json>")
console.log(feedbackMarkdown(buildFeedbackReport(await Bun.file(file).json())))
