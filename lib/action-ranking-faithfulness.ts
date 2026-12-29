/**
 * Checks that an explanation says only what the data says. Used by the tests and the benchmark, not by the app.
 * It works from the texts alone and recomputes every value itself, so a mistake in the ranker's own
 * wording or arithmetic is found. It shares only the approval policy and the quotation-count rule.
 */

import { DELIVERY_HORIZON_DAYS, FULL_URGENCY_DAYS, WEIGHTS, type RankedAction } from "@/lib/action-ranking"
import { easiestOffer, OFFER_EXPIRING_DAYS, LINK_EXPIRING_DAYS, snapshotValue, usableOffers, type ActionSnapshot } from "@/lib/business-events"
import { evaluateAwardPolicy } from "@/lib/procurement-policy"
import { documentFieldLabels } from "@/lib/quotation-checks"

const DAY_MS = 86_400_000

/** Capitalised words the templates use. Any other capitalised word has to be a name from the data. */
const VOCABULARY = new Set(
  `A Any After Approval Awarding Budget Delivery Email Lead Missing No Nobody Not Only Ordered Quantity Request RFQ RFQs Supplier The Waiting ${Object.values(documentFieldLabels).join(" ")}`
    .replace(/[()]/g, "")
    .split(" "),
)

type Amount = { amount: number; currency: string; confirmed: boolean }

function evidenceOf({ facts, requestId }: RankedAction, snapshot: ActionSnapshot, today: Date) {
  const names: string[] = []
  const numbers = new Set<number>()
  const dates = new Set<string>()
  const distances = new Set<number>()
  const amounts: Amount[] = []
  const midnight = Date.parse(today.toISOString().slice(0, 10))
  const at = (path: string) => snapshotValue(snapshot, path)
  const leads: number[] = []
  let due: number | null = null

  for (const { path, value } of facts) {
    const field = path.split(".").at(-1)!
    if (typeof value === "number" || (typeof value === "string" && value !== "" && Number.isFinite(Number(value)))) numbers.add(Number(value))
    if (field === "name" || field === "title" || field === "resourceType" || field === "currency") names.push(String(value))
    if (field === "leadTimeDays" && value !== null) {
      leads.push(Number(value))
      distances.add(Number(value))
    }
    if (["createdAt", "sentAt", "submittedAt", "expiresAt"].includes(field)) {
      dates.add(String(value).slice(0, 10))
      distances.add(Math.floor(Math.abs(today.getTime() - Date.parse(String(value))) / DAY_MS))
    }
    if (field === "validUntil" && value) {
      dates.add(String(value))
      distances.add((Date.parse(String(value)) - midnight) / DAY_MS)
    }
    if (field === "deliveryDate" && value) {
      due = Date.parse(String(value))
      dates.add(new Date(due).toISOString().slice(0, 10))
      dates.add(String(value))
      distances.add(Math.abs(Math.ceil((due - today.getTime()) / DAY_MS)))
    }
    if (field === "totalPrice" && value !== null) {
      const quotation = path.split(".")[0]
      const own = path.includes(".document.") ? at(path.replace(/totalPrice$/, "currency")) : null
      amounts.push({ amount: Number(value), currency: String(own ?? at(`${quotation}.currency`)).toUpperCase(), confirmed: !path.includes(".extracted.") })
    }
    if (path.endsWith("budget.amount")) {
      const data = path.replace(/\.budget\.amount$/, "")
      const currency = String(at(`${data}.budget.currency`)).toUpperCase()
      const perUnit = at(`${data}.budget.type`) === "per_unit"
      amounts.push({ amount: Number(value), currency, confirmed: true })
      if (perUnit) amounts.push({ amount: Number(value) * Number(at(`${data}.quantity`)), currency, confirmed: true })
    }
  }
  if (due !== null && leads.length > 0) distances.add(Math.round((midnight + Math.min(...leads) * DAY_MS - due) / DAY_MS))

  const request = snapshot.requests.find((r) => r.id === requestId)
  const suppliers = new Set(request?.quotations.map((q) => q.supplierId)).size
  const required = request && easiestOffer(usableOffers(request, today))?.policy.tier?.quotesRequired
  return { amounts, dates, distances, names, numbers, required, suppliers }
}

/** 1 to 5, or null for a currency without tiers. */
function tierOf(amount: number, currency: string): number | null {
  const { escalations, tier } = evaluateAwardPolicy({
    document: { attached: false, extracted: null, reviewed: null },
    quotation: { currency, leadTimeDays: null, totalPrice: String(amount), unitPrice: "0" },
    quotesReceived: 99,
    request: null,
    supplier: { name: "", status: "ACTIVE" },
  })
  return tier && escalations.find((e) => e.rule === tier.rule)!.level - 1
}

/** The share a factor text implies, or null when it implies none. */
function impliedShare(name: string, text: string): number | null {
  const n = Number(/(\d+) days?\b/.exec(text)?.[1] ?? 0)
  if (name === "money") return (Number(/tier (\d)/.exec(text)?.[1] ?? 2) - 1) / 4
  if (/^Waiting/.test(text) || /late\.$/.test(text)) return n / FULL_URGENCY_DAYS
  if (/date passed/.test(text)) return 1
  if (/^Delivery is requested/.test(text)) return 1 - n / DELIVERY_HORIZON_DAYS
  if (/offer expires/.test(text)) return 1 - n / (OFFER_EXPIRING_DAYS + 1)
  if (/link expired/.test(text)) return 1
  if (/link expires/.test(text)) return 1 - n / (LINK_EXPIRING_DAYS + 1)
  return null
}

/** Every claim in a text that the evidence does not support. */
function unsupportedInText(text: string, evidence: ReturnType<typeof evidenceOf>): string[] {
  const problems: string[] = []
  const take = (pattern: RegExp, supported: (...groups: string[]) => boolean) => {
    rest = rest.replace(pattern, (match, ...groups) => {
      if (!supported(...groups)) problems.push(match)
      return " "
    })
  }
  let rest = text
  // Longest first, so "Acme" does not break "Acme Labs".
  for (const name of [...evidence.names].sort((a, b) => b.length - a.length)) rest = rest.replaceAll(name, " ")

  take(/(\d{4}-\d\d-\d\d(?:T[\d:.]+Z)?)/g, (date) => evidence.dates.has(date))
  const unconfirmed = /not confirmed|Nobody has confirmed|first read/.test(text)
  let amountInText: Amount | undefined
  take(/\b([A-Z]{3}) (\d[\d,]*(?:\.\d+)?)/g, (currency, digits) => {
    const amount = Number(digits.replaceAll(",", ""))
    amountInText = evidence.amounts.find((a) => a.currency === currency && Math.abs(a.amount - amount) < 0.006 && (a.confirmed || unconfirmed))
    return !!amountInText
  })
  const tier = amountInText && tierOf(amountInText.amount, amountInText.currency)
  take(/tier (\d+) of (\d+)/g, (n, of) => Number(n) === tier && of === "5")
  take(/no approval tier exists/g, () => tier === null)
  take(/(\d+) days?\b/g, (n) => evidence.distances.has(Number(n)))
  take(/\b(expires|requested) today\b/g, () => evidence.distances.has(0))
  take(/(\d+) of the (\d+) suppliers/g, (k, n) => Number(k) === evidence.suppliers && Number(n) === evidence.required)
  take(/(\d[\d,]*(?:\.\d+)?)/g, (n) => evidence.numbers.has(Number(n.replaceAll(",", ""))))
  take(/([\p{Lu}][\p{L}\d&-]*)/gu, (word) => VOCABULARY.has(word))
  return problems.map((p) => `${JSON.stringify(p.trim())} in ${JSON.stringify(text)}`)
}

export type Faithfulness = { claims: number; problems: string[] }

/** `claims` counts the texts and factor scores checked. An empty `problems` means every one of them holds. */
export function checkExplanation(action: RankedAction, snapshot: ActionSnapshot, today: Date): Faithfulness {
  const texts = [action.reason, ...action.factors.map((f) => f.text), ...action.facts.map((f) => f.text)]
  const claims = texts.length + action.facts.length + action.factors.length + 1
  const wrongFacts = action.facts.filter(({ path, value }) => snapshotValue(snapshot, path) !== value)
  // The texts are checked against the facts, so wrong facts end the check.
  if (wrongFacts.length > 0) return { claims, problems: wrongFacts.map(({ path, value }) => `${path} is not ${JSON.stringify(value)} in the snapshot`) }

  const evidence = evidenceOf(action, snapshot, today)
  const problems = texts.flatMap((text) => unsupportedInText(text, evidence))

  for (const { max, name, points, text } of action.factors) {
    const share = impliedShare(name, text)
    const expected = share === null ? points : Math.round(Math.min(1, Math.max(0, share)) * WEIGHTS[name])
    if (points !== expected || max !== WEIGHTS[name]) problems.push(`${points} points do not follow from ${JSON.stringify(text)}`)
  }
  if (action.score !== action.factors.reduce((sum, f) => sum + f.points, 0)) problems.push("the score is not the sum of its factors")
  return { claims, problems }
}

/** Copies of the action with one wrong number or supplier name each, to measure whether the check notices. */
export function corruptedCopies(action: RankedAction): RankedAction[] {
  const names = action.facts.filter((f) => f.path.endsWith("supplier.name")).map((f) => String(f.value))
  const corrupt = (text: string) => [
    ...[...text.matchAll(/\d+/g)].map(({ 0: digits, index }) => text.slice(0, index) + String(Number(digits) + 1).padStart(digits.length, "0") + text.slice(index + digits.length)),
    ...names.filter((name) => text.includes(name)).map((name) => text.replace(name, "Wrongname")),
  ]
  return [
    ...corrupt(action.reason).map((reason) => ({ ...action, reason })),
    ...action.factors.flatMap((f, i) => corrupt(f.text).map((text) => ({ ...action, factors: action.factors.with(i, { ...f, text }) }))),
  ]
}
