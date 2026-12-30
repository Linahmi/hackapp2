// Plants wrong figures into right sentences about the fictional records, and counts what each check notices. No model.
//   bun run scripts/plant-claims.mjs        Part 1 of evals/copilot/PROTOCOL-claims.md
import { fixtureData, requests, TODAY } from "../evals/copilot/fixture"
import { checkClaims } from "../lib/copilot/claims"
import { createCopilotTools } from "../lib/copilot/tools"
import { verifyAnswer } from "../lib/copilot/verify"

const today = TODAY.toISOString().slice(0, 10)
const isDate = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)

/** Every number and date of every record, with its path. Records inside a record are visited on their own. */
function fieldsIn(steps) {
  const found = new Map()
  const leaves = (record, value, path) => {
    if (typeof value === "number" || isDate(value)) found.set(`${record.ref}#${path}`, { ref: record.ref, path, value, name: record.supplierName ?? record.title ?? record.requestTitle })
    else if (value && typeof value === "object" && !Array.isArray(value) && (value === record || !value.ref)) for (const [key, item] of Object.entries(value)) leaves(record, item, path ? `${path}.${key}` : key)
  }
  const visit = (value) => {
    if (!value || typeof value !== "object") return
    if (typeof value.ref === "string") leaves(value, value, "")
    Object.values(value).forEach(visit)
  }
  steps.forEach((s) => visit(s.output))
  return [...found.values()]
}

/** The same number every time, so the result can be repeated. */
let seed = 7
const random = (n) => (seed = (seed * 48271) % 2147483647) % n
const changeDigit = (value) => {
  const text = String(value)
  const places = [...text].flatMap((c, i) => (/\d/.test(c) ? [i] : []))
  const at = places[random(places.length)]
  return text.slice(0, at) + ((Number(text[at]) + 1 + random(8)) % 10) + text.slice(at + 1)
}

const counts = {}
const add = (kind, sentence, steps) => {
  const row = (counts[kind] ??= { sentences: 0, "flagged by the present check": 0, "flagged by the claim check": 0 })
  row.sentences++
  row["flagged by the present check"] += verifyAnswer(sentence, new Map(), [today, ...steps.map((s) => s.output)]).unverifiedNumbers.length > 0
  row["flagged by the claim check"] += checkClaims(sentence, steps, today).some((c) => c.status !== "match")
}

for (const request of requests) {
  const ctx = { data: fixtureData, userId: request.userId, today: TODAY, userText: "", sources: new Map(), proposals: new Map() }
  const tools = createCopilotTools(ctx)
  const ref = `request:${request.id}`
  const steps = []
  for (const [name, input] of [["get_request", { request: ref }], ["compare_quotations", { request: ref }], ...request.messages.map((m) => ["supplier_history", { supplier: `supplier:${m.supplierId}` }])])
    steps.push({ name, output: await tools[name].execute(input) })
  const fields = fieldsIn(steps)
  const say = ({ name, path }, value, target) => `${name}: ${path.replace(/\W/g, " ")} is ${value} [${target.ref}#${target.path}].`
  const differs = (a, b) => typeof a.value === typeof b.value && a.value !== b.value
  for (const field of fields) {
    if (field.value === today) continue
    add("right", say(field, field.value, field), steps)
    add("1. one digit changed", say(field, changeDigit(field.value), field), steps)
    for (const other of fields.filter((f) => f.path === field.path && f.ref !== field.ref && f.ref.split(":")[0] === field.ref.split(":")[0] && differs(f, field))) {
      add("2. another record's figure", say(field, other.value, field), steps)
      add("4. another record's figure and citation", say(field, other.value, other), steps)
    }
    for (const other of fields.filter((f) => f.ref === field.ref && f.path !== field.path && differs(f, field))) add("3. another field's figure", say(field, other.value, field), steps)
  }
}
const order = Object.keys(counts).sort((a, b) => (a === "right" ? -1 : b === "right" ? 1 : a.localeCompare(b)))
const result = { data: "synthetic, planted errors", ...Object.fromEntries(order.map((k) => [k, counts[k]])) }
await Bun.write("evals/copilot/results/planted-claims.json", JSON.stringify(result, null, 1) + "\n")
console.table(Object.fromEntries(order.map((k) => [k, counts[k]])))
