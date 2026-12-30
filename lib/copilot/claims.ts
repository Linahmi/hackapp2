/** Checks that each figure in an answer is the one in the record and field it names. Pure. See evals/copilot/PROTOCOL-claims.md. */
import { ID, KIND, numbersInAnswer, numbersInRecords } from "./verify"

/** "quotation:<id>#document.total". Counts of a whole list have no record, so they name the tool. */
const TARGET = new RegExp(`(${KIND}:(?:\\w+:)?${ID}|list_requests|next_actions)(?:#(\\w+(?:\\.\\w+)*))?`, "gi")
const GROUP = new RegExp(`(?:\\s*[,;]?\\s*[[(][^\\][()]*(?:${KIND}:(?:\\w+:)?${ID}|list_requests|next_actions)[^\\][()]*[\\])])+`, "gi")

export type Claim = { text: string; status: "match" | "other value" | "unknown field" | "no field named" }
type Step = { name: string; output: unknown }

/** Every object that the tools returned under a ref. The same record can come from several tools. */
function recordsIn(steps: Step[]) {
  const records = new Map<string, unknown[]>()
  const add = (ref: string, value: unknown) => records.set(ref.toLowerCase(), [...(records.get(ref.toLowerCase()) ?? []), value])
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return
    // A comparison describes its request without a `ref` of its own.
    const { ref, requestRef } = value as { ref?: unknown; requestRef?: unknown }
    if (typeof ref === "string") add(ref, value)
    else if (typeof requestRef === "string") add(requestRef, value)
    Object.values(value).forEach(visit)
  }
  for (const { name, output } of steps) {
    add(name, output)
    visit(output)
  }
  return records
}

/** The numbers and dates in one field, or null when there is no such field. */
function figuresAt(record: unknown, path: string) {
  let value = path.split(".").reduce<unknown>((at, key) => (at && typeof at === "object" && Object.hasOwn(at, key) ? (at as Record<string, unknown>)[key] : undefined), record)
  // { value, n }: the figure is the value, and n is a field of its own.
  if (value && typeof value === "object" && "value" in value) value = value.value
  const leaf = value === null || typeof value === "number" || typeof value === "string" || (Array.isArray(value) && value.every((v) => typeof v === "string"))
  // A supplier's free note may say anything, so it proves nothing.
  return leaf && !/(?:^|\.)supplierNotes$/.test(path) ? numbersInRecords(value) : null
}

/** Titles and names can hold digits, such as "Cleaning services 2026". */
function namesIn(value: unknown, found = new Set<string>()) {
  if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "string" && /^(?:title|requestTitle|supplierName)$/.test(key) && /\d/.test(item)) found.add(item)
      else namesIn(item, found)
    }
  return found
}

export function checkClaims(answer: string, steps: Step[], today: string): Claim[] {
  const records = recordsIn(steps)
  const names = [...namesIn(steps.map((s) => s.output))].sort((a, b) => b.length - a.length)
  const claims: Claim[] = []
  const judge = (prose: string, group: string) => {
    const text = names.reduce((rest, name) => rest.replaceAll(name, " "), prose.replace(/\[\d+\]/g, "").replace(/^\s*\d+[.)]\s/gm, ""))
    const named = [...group.matchAll(TARGET)].filter(([, , path]) => path)
    const fields = named.flatMap(([, ref, path]) => (records.get(ref.toLowerCase()) ?? []).map((record) => figuresAt(record, path)).filter((f) => f !== null))
    for (const { text: figure, readings } of numbersInAnswer(text)) {
      if (figure === today) continue
      const status = !named.length ? "no field named" : fields.some((f) => readings.some((r) => f.has(r))) ? "match" : fields.length ? "other value" : "unknown field"
      claims.push({ text: figure, status })
    }
  }
  let from = 0
  // Each figure belongs to the next citation after it.
  for (const group of answer.matchAll(GROUP)) {
    judge(answer.slice(from, group.index), group[0])
    from = group.index + group[0].length
  }
  judge(answer.slice(from), "")
  return claims
}
