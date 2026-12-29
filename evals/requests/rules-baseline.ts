/** What a day of regular expressions gets you: the baseline the model must beat. Tuned on dev.json only, not used by the app. */
import { normalizeCurrency } from "../../lib/procurement-currency"
import { procurementFieldKeys } from "../../lib/procurement-extraction"
import type { Reading } from "../../lib/procurement-extraction-scoring"
import { validateLocationCandidate } from "../../lib/procurement-location-validation"

const NUMBER = String.raw`\d{1,3}(?:[ '’.,]\d{3})+|\d+(?:[.,]\d{1,2})?`
const MONEY = String.raw`chf|eur|euros?|gbp|usd|pounds?|dollars?|francs?|franken|€|\$|£`
const MONTHS = ["jan|gen", "feb|fév|fev", "mar|mär|mrz", "apr|avr", "may|mai|mag", "jun|juin|giu", "jul|juil|lug", "aug|août|aou|ago", "sep|set", "oct|okt|ott", "nov", "dec|déc|dez|dic"]
const ITEMS =
  "laptops?|ordinateurs? portables?|monitors?|monitor|écrans?|conference tables?|tables?|tische|headsets?|chairs?|chaises(?: de réunion)?|bürostühle|sedie|laser printers?|printers?|drucker|stampanti|imprimantes?|standing desks?|desks?|scrivanie|tablets?|projectors?|gloves|phones?|machines? à café|casques de chantier|tabourets|server|kaffeebohnen"

const number = (text: string) => Number(text.replace(/[ '’]|[.,](?=\d{3}(?!\d))/g, "").replace(",", "."))
const iso = (date: Date) => date.toISOString().slice(0, 10)

function readDate(text: string, today: string) {
  const now = new Date(today)
  const year = now.getUTCFullYear()
  const written = text.match(/\b(\d{4})-(\d\d)-(\d\d)\b/)
  if (written) return written[0]
  const numeric = text.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/)
  if (numeric) return `${numeric[3]}-${numeric[2].padStart(2, "0")}-${numeric[1].padStart(2, "0")}`
  for (const [i, names] of MONTHS.entries()) {
    const day = text.match(new RegExp(String.raw`(?<!\d)(\d{1,2})(?:\.|st|nd|rd|th|er|°)?\s+(?:${names})\p{L}*\s*(\d{4})?`, "iu"))
    if (day) return `${day[2] ?? year}-${String(i + 1).padStart(2, "0")}-${day[1].padStart(2, "0")}`
    if (new RegExp(String.raw`\b(?:end of|ende|fin|fine)\s+(?:${names})`, "iu").test(text)) return iso(new Date(Date.UTC(year, i + 1, 0)))
    if (new RegExp(String.raw`\b(?:mid|mi|mitte|metà)[ -](?:${names})`, "iu").test(text)) return `${year}-${String(i + 1).padStart(2, "0")}-15`
  }
  const relative = text.match(/\b(?:in|within|dans|entro|sous)\s+(\d+|two|deux|zwei|due)\s+(day|week|jour|semaine|tag|woche|giorn|settiman)/i)
  if (relative) {
    const count = Number(relative[1]) || 2
    return iso(new Date(now.getTime() + count * (/^(w|s)/i.test(relative[2]) ? 7 : 1) * 864e5))
  }
  return /asap|au plus vite/i.test(text) ? today : null
}

function readBudget(text: string): Reading["budget"] {
  const money =
    text.match(new RegExp(String.raw`(?<currency>${MONEY})\s*(?<amount>${NUMBER})(?<k>k)?`, "i")) ??
    text.match(new RegExp(String.raw`(?<amount>${NUMBER})(?<k>\s?k| mila)?\s*(?<currency>${MONEY})`, "i")) ??
    text.match(new RegExp(String.raw`budget\D{0,15}(?<amount>${NUMBER})(?<k>k)?`, "i"))
  if (!money?.groups) return null
  const { amount, k, currency } = money.groups
  const after = text.slice(money.index! + money[0].length, money.index! + money[0].length + 16)
  return {
    amount: number(amount) * (k ? 1000 : 1),
    currency: normalizeCurrency(currency === "Franken" ? "CHF" : currency),
    basis: /^\s*(each|per|pro|pièce|la pièce|l'una|apiece)/i.test(after) ? "per_unit" : "total",
  }
}

export function rulesReading(text: string, today: string): Reading {
  const item = text.match(new RegExp(String.raw`(?<!\p{L})(?:${ITEMS})(?!\p{L})`, "iu"))?.[0]
    // Unknown item: the words after the first number, up to a comma or a small word.
    ?? text.match(/(?<![\d.,'])\d{1,5}\s+(?:x\s+)?(\p{L}{3,}(?:[ -](?!with|for|to|in|and|avec|pour|mit|für|per|con|da|de)\p{L}{3,}){0,2})/u)?.[1]
    ?? null
  const before = item && text.slice(0, text.indexOf(item)).match(/(?<![\d.,'])(\d{1,5})(?:\s+(?:x\s+)?\p{L}+){0,3}\s*$/u)
  const quantity = before?.[1] ?? text.match(/^\D{0,25}?(\d{1,5})\s/)?.[1] ?? text.match(/(\d+)\s*(?:stück|pcs|pieces)/i)?.[1]
  // Single capitalised words only: the longer the phrase, the more the place check lets through.
  const place = [...text.matchAll(/\p{Lu}\p{L}+/gu)].map(([word]) => validateLocationCandidate(word)).find((p) => p?.kind === "city")
  const reading = {
    resourceType: item,
    quantity: quantity ? Number(quantity) : null,
    budget: readBudget(text),
    deliveryDate: readDate(text, today),
    location: place?.name ?? null,
    country: place?.country ?? null,
    priority:
      /\bno rush|rien ne presse|eilt aber nicht|nessuna fretta|low priority|priorité basse|bassa/i.test(text) ? "low"
      : /urgent|urgnt|asap|high|haute|hohe|dringend|urgente|alta|au plus vite/i.test(text) ? "high"
      : /normal|medium/i.test(text) ? "medium"
      : null,
    specifications: [...text.matchAll(/\d+\s?(?:x\s?\d+\s?)?(?:gb|go|tb|inch|pouces|pollici|zoll|lumens|cm|litres)(?:\s(?:ram|ssd))?\b|\b(?:4k|1080p|a3|ip\d\d)\b/gi)].map(([spec]) => spec),
    constraints: [],
  }
  const filled = procurementFieldKeys.filter((f) => (Array.isArray(reading[f]) ? reading[f].length : reading[f] !== null))
  return { ...reading, filled, confidence: Object.fromEntries(procurementFieldKeys.map((f) => [f, Number(filled.includes(f))])) as Reading["confidence"] }
}
