/** Checks an answer against what the tools returned. Pure, so saved answers can be checked again offline. */
import type { Source } from "./tools"

export const ID = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"
export const KIND = "(?:request|quotation|supplier|message|action)"
const REF = new RegExp(`${KIND}:[\\w:-]+`, "gi")
/** "[quotation:x, request:y]", or a ref written without brackets. A field can follow each: "quotation:x#typedTotal". */
const CITATION = new RegExp(`\\s*(?:[[(]\\s*(?:(?:${KIND}:|(?:list_requests|next_actions)#)[^\\])]*)[\\])]|${KIND}:(?:\\w+:)?${ID}(?:#\\w+(?:\\.\\w+)*)?)`, "gi")

export const ABSTAIN_PHRASE = "Your records do not show this"

const DATE = /\d{4}-\d\d-\d\d/g
/** Thousands groups with any common separator, then decimals. */
const ANSWER_NUMBER = /\d{1,3}(?:[,.'’\u00a0\u202f ]\d{3})+(?!\d)(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g
const RECORD_NUMBER = /\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?/g

export type AnswerNumber = { text: string; readings: (number | string)[] }

/** Numbers and ISO dates in a text a model or a person wrote, with every way to read their separators. */
export function numbersInAnswer(text: string): AnswerNumber[] {
  const dates = (text.match(DATE) ?? []).map((date) => ({ text: date, readings: [date] }))
  const numbers = (text.replace(DATE, " ").match(ANSWER_NUMBER) ?? []).map((token) => {
    const t = token.replace(/['’\s]/g, "")
    const readings = [t.replace(/,/g, ""), t.replace(/\./g, "").replace(",", "."), t.replace(/[.,]/g, "")]
    // Without a group of three digits, the separator can only mark decimals.
    return { text: token, readings: (/[.,]\d{3}(?!\d)/.test(t) ? readings : [t.replace(",", ".")]).map(Number).filter(Number.isFinite) }
  })
  return [...dates, ...numbers]
}

/** Free text from suppliers, or only an identifier: a number there does not count as a fact. */
const SKIPPED = /^(?:supplierNotes|paymentTerms|ref|.*Ref)$/

/** Every number and ISO date in tool outputs, except those in free text from suppliers. */
export function numbersInRecords(value: unknown, found = new Set<number | string>()): Set<number | string> {
  if (typeof value === "number") found.add(value)
  else if (typeof value === "string") {
    const text = value.replace(new RegExp(ID, "gi"), " ")
    for (const date of text.match(DATE) ?? []) found.add(date)
    for (const number of text.replace(DATE, " ").match(RECORD_NUMBER) ?? []) found.add(Number(number.replace(/,/g, "")))
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) if (!SKIPPED.test(key)) numbersInRecords(item, found)
  }
  return found
}

export type VerifiedAnswer = {
  /** With [1], [2] in place of refs. */
  answer: string
  sources: (Source & { n: number })[]
  /** Cited refs that no tool returned. They are removed from the answer. */
  unknownRefs: string[]
  /** Numbers that no record returned by a tool contains. */
  unverifiedNumbers: string[]
  abstained: boolean
}

export function verifyAnswer(text: string, known: Map<string, Source>, toolOutputs: unknown[]): VerifiedAnswer {
  const cited = new Map<string, Source & { n: number }>()
  const unknownRefs: string[] = []
  const markers = (match: string) => {
    const numbers = (match.match(REF) ?? []).flatMap((raw) => {
      const source = known.get(raw.toLowerCase())
      if (!source) {
        unknownRefs.push(raw)
        return []
      }
      if (!cited.has(source.ref)) cited.set(source.ref, { ...source, n: cited.size + 1 })
      return [cited.get(source.ref)!.n]
    })
    return [...new Set(numbers)].map((n) => ` [${n}]`).join("")
  }
  // Markers the model wrote itself would look like checked sources.
  const answer = text.replace(/\s*\[\d+\]/g, "").replace(CITATION, markers).trim()

  const facts = numbersInRecords(toolOutputs)
  const prose = answer.replace(/ \[\d+\]/g, "").replace(/^\s*\d+[.)]\s/gm, "")
  const unverified = numbersInAnswer(prose).filter((n) => !n.readings.some((r) => facts.has(r)))
  return {
    answer,
    sources: [...cited.values()],
    unknownRefs: [...new Set(unknownRefs)],
    unverifiedNumbers: [...new Set(unverified.map((n) => n.text))],
    abstained: answer.toLowerCase().includes(ABSTAIN_PHRASE.toLowerCase()),
  }
}
