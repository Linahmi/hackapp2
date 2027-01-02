/** Text that the request reader did not use, because it took it for instructions to the software. Plain code, also used in the browser. */
import type { ProcurementFieldKey } from "@/lib/procurement-extraction"

/** Replaces the first match of each passage with spaces, so every other position in the text stays the same. */
export function blankPassages(text: string, passages: string[]) {
  return passages.reduce((rest, passage) => {
    const words = passage.trim().split(/\s+/).filter(Boolean)
    if (!words.length) return rest
    const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")
    return rest.replace(new RegExp(pattern), (found) => " ".repeat(found.length))
  }, text)
}

/** What blankPassages took out, in the buyer's own words. */
export function leftOutPassages(text: string, rest: string) {
  const passages: string[] = []
  let passage = ""
  for (let i = 0; i <= text.length; i++) {
    if (i < text.length && (rest[i] !== text[i] || (passage && /\s/.test(text[i])))) passage += text[i]
    else if (passage) {
      passages.push(passage.trim())
      passage = ""
    }
  }
  return passages
}

/** Passages from several reads of one text. A passage that is part of another one is dropped. */
export function joinLeftOut(a: string[], b: string[]) {
  const all = [...new Set([...a, ...b])]
  return all.filter((passage) => !all.some((other) => other !== passage && other.includes(passage)))
}

const MONTHS = "jan|gen|feb|fév|mar|mär|mrz|apr|avr|may|mai|mag|jun|juin|giu|jul|juil|lug|aug|août|ago|sep|set|oct|okt|ott|nov|dec|déc|dez|dic"
const DATE = new RegExp(String.raw`\d{4}-\d\d-\d\d|\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?!\d)|\d{1,2}\S{0,2}\s+(?:${MONTHS})\p{L}*(?:\s+\d{4})?|(?<!\p{L})(?:${MONTHS})\p{L}*\s+(?:the\s+)?\d`, "giu")
const MONEY = /(?:\p{Sc}|(?<!\p{L})(?:chf|eur|usd|gbp|fr))[\p{L}.]*\s*\d[\d.,'’ ]*|\d[\d.,'’ ]*\s*(?:\p{Sc}|(?:chf|eur|usd|gbp|fr|dollar|pound|pfund|sterl)\p{L}*)/giu
/**
 * shortcut: English, German, French and Italian words. It missed 4 of 26 wrong values in review-test, so the form asks for
 * every value instead and only the evaluation uses this. Measure again on new requests before the form relies on it.
 */
const MENTIONS: [ProcurementFieldKey, RegExp][] = [
  ["deliveryDate", /(?<!\p{L})(?:dates?|datum|data|deadline|termin|scadenza|today|tomorrow|heute|morgen|demain|oggi|domani|weeks?|wochen?|semaines?|settiman\p{L}*)(?!\p{L})/iu],
  ["budget", /\p{Sc}|(?<!\p{L})(?:budget|price|prix|preis|prezzo|chf|eur|usd|gbp|euros?|francs?|franken|franchi|dollar\p{L}*|pounds?)(?!\p{L})/iu],
  ["priority", /priorit|urgen|dringend|(?<!\p{L})(?:rush|asap|eilt|eilig|pressé|fretta)(?!\p{L})/iu],
  ["location", /(?<!\p{L})(?:places?|locations?|ort|lieu|luogo|deliver\p{L}*|\p{L}*liefer\p{L}*|livr\p{L}*|consegn\p{L}*|spedi\p{L}*|ship\p{L}*)(?!\p{L})/iu],
  ["location", /(?<!\p{L})(?:to|at|à|nach|in|a|per|pour|für|from|von|de|da)\s+\p{Lu}/u],
  ["quantity", /(?<!\p{L})(?:quantity|menge|anzahl|quantité|quantità)(?!\p{L})/iu],
]

/** Fields that the left-out text seems to say something about. */
export function mentionedFields(passages: string[]): ProcurementFieldKey[] {
  const text = passages.join("\n")
  const found = MENTIONS.filter(([, pattern]) => pattern.test(text)).map(([field]) => field)
  const withoutDates = text.replace(DATE, " ")
  if (withoutDates !== text) found.push("deliveryDate")
  // A number that is neither a date nor an amount of money may be a quantity.
  if (/\d/.test(withoutDates.replace(MONEY, " "))) found.push("quantity")
  return [...new Set(found)]
}
