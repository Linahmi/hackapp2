/**
 * Procurement policy engine and escalation routing, ported from hackapp
 * (lib/policyEngine.js, lib/escalationRouter.js, data/policies.json).
 *
 * Pure and deterministic: no database, no network, no LLM.
 * It judges one quotation at award time, using what the request, the supplier
 * and the received quotations say.
 */

import type { SupplierStatus } from "@/db/procurement-schema"
import type { DocumentValues } from "@/lib/quotation-checks"

const ROLES = {
  1: "Requester",
  2: "Business Owner",
  3: "Procurement Manager",
  4: "Head of Category",
  5: "Head of Strategic Sourcing",
  6: "CPO",
} as const

type Level = keyof typeof ROLES

export type PolicyEscalation = {
  rule: string
  level: Level
  escalateTo: (typeof ROLES)[Level]
  reason: string
  action: string
}

/** What is known about the file attached to a quotation. */
export type PolicyDocument = {
  attached: boolean
  /** Read by the model. Null until the buyer opens the document check. */
  extracted: DocumentValues | null
  /** Confirmed by the buyer. Null until confirmed. */
  reviewed: DocumentValues | null
}

export type PolicyEvaluation = {
  /** The amount every limit is checked against. Never below the supplier's typed total. */
  assessedTotal: number
  /** Null when no approval tier exists for the quotation's currency. */
  tier: { rule: string; quotesRequired: number } | null
  quotesReceived: number
  /** Most senior first. */
  escalations: PolicyEscalation[]
  /** Category and country rules to check by hand. They never block. */
  notes: { rule: string; text: string }[]
  /** The award needs a human other than the buyer (any level 3+ escalation). */
  requiresApproval: boolean
  /** Set when the supplier cannot be awarded at all. */
  blockedReason: string | null
}

type Tier = { rule: string; max: number; quotes: number; level: Level }

const tiers = (firstId: number, maxAmounts: number[]): Tier[] =>
  [...maxAmounts, Infinity].map((max, i) => ({
    rule: `AT-${String(firstId + i).padStart(3, "0")}`,
    max,
    quotes: Math.min(i + 1, 3),
    level: (i + 2) as Level,
  }))

const APPROVAL_TIERS: Record<string, Tier[]> = {
  EUR: tiers(1, [24999.99, 99999.99, 499999.99, 4999999.99]),
  CHF: tiers(6, [24999.99, 99999.99, 499999.99, 4999999.99]),
  USD: tiers(11, [27000, 108000, 540000, 5400000]),
}

// shortcut: categories are matched on words in the free-text resource type,
// replace with a category field once requests store one.
const CATEGORY_RULES: {
  rule: string
  match: RegExp
  text: string
  applies?: (quantity: number | undefined, total: number) => boolean
}[] = [
  { rule: "CR-002", match: /mobile workstation/, applies: (quantity) => (quantity ?? 0) > 50, text: "Above 50 units, mobile workstations need a compatibility review with the engineering or CAD lead." },
  { rule: "CR-005", match: /managed (cloud|platform)/, applies: (_, total) => total > 250000, text: "Managed cloud platforms above 250,000 need a security architecture review." },
  { rule: "CR-006", match: /(reception|lounge).*furniture|furniture.*(reception|lounge)/, text: "Reception and lounge projects need business design sign-off before award." },
  { rule: "CR-007", match: /software development|consult(ing|ant)/, text: "Above 60 consulting days, named CVs or equivalent profiles are required." },
  { rule: "CR-008", match: /cyber ?security|penetration test/, text: "Cybersecurity suppliers must show relevant certifications or equivalent references." },
  { rule: "CR-009", match: /search engine marketing|\bsem\b/, text: "SEM proposals should include a performance baseline or benchmark assumptions." },
]

const COUNTRY_RULES: { rule: string; countries: string[]; text: string }[] = [
  { rule: "GR-002", countries: ["germany"], text: "Urgent device requests in Germany need delivery capability within the requested deadline." },
  { rule: "GR-003", countries: ["france"], text: "Business-facing services in France should support French-language delivery where relevant." },
  { rule: "GR-004", countries: ["spain"], text: "Large furniture or device rollouts in Spain should show installation or deployment support." },
  { rule: "GR-005", countries: ["united states", "canada", "brazil", "mexico"], text: "Financial and healthcare data must stay in-country: check the supplier's data centre location for sensitive workloads." },
  { rule: "GR-006", countries: ["singapore", "australia", "japan", "india"], text: "Local financial-data rules may apply: check in-country data residency for regulated categories." },
  { rule: "GR-007", countries: ["united arab emirates", "south africa"], text: "Check the supplier's personal-data compliance documents (UAE PDPL, South Africa POPIA) before award." },
  { rule: "GR-008", countries: ["brazil", "mexico"], text: "A data processing agreement must be in place before signature (LGPD, LFPDPPP)." },
]

const DAY_MS = 24 * 60 * 60 * 1000

const cents = (amount: number) => Math.round(amount * 100)

function money(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
}

export function evaluateAwardPolicy({
  document,
  quotation,
  quotesReceived,
  request,
  supplier,
  today = new Date(),
}: {
  /** Required, so no caller can forget the attached document. */
  document: PolicyDocument
  quotation: { currency: string; leadTimeDays: number | null; totalPrice: string; unitPrice: string }
  /** Number of different suppliers that sent a quotation for this request. */
  quotesReceived: number
  /** procurement_request.structured_data (a NormalizedProcurementRequest, or null). */
  request: unknown
  supplier: { name: string; status: SupplierStatus }
  today?: Date
}): PolicyEvaluation {
  const data = (request ?? {}) as {
    budget?: { amount: number; currency: string; type: string }
    constraints?: string[]
    deliveryDate?: string
    location?: string
    locationCountry?: string
    quantity?: number
    resourceType?: string
  }
  const typedTotal = Number(quotation.totalPrice)
  const currency = quotation.currency.toUpperCase()
  const category = (data.resourceType ?? "").toLowerCase()
  const constraints = (data.constraints ?? []).join(" ").toLowerCase()
  const country = (data.locationCountry ?? data.location ?? "").toLowerCase()

  const escalations: PolicyEscalation[] = []
  const escalate = (rule: string, level: Level, reason: string, action: string) =>
    escalations.push({ rule, level, escalateTo: ROLES[level], reason, action })

  // ── Attached document: a lower typed total must not lower the approval level ──
  const { extracted, reviewed } = document.attached ? document : { extracted: null, reviewed: null }
  const stated = [extracted, reviewed].filter((values) => values !== null)
  const otherCurrency = stated.find((values) => values.currency && values.currency !== currency)?.currency
  const documentTotals = stated
    .filter((values) => !values.currency || values.currency === currency)
    .flatMap((values) => (values.totalPrice === null ? [] : [cents(values.totalPrice) / 100]))
  const total = Math.max(typedTotal, ...documentTotals)

  if (document.attached && !(extracted && reviewed)) {
    escalate("DOC-001", 3, `The attached document has not been ${extracted ? "confirmed" : "read"} yet. Open "Check document" and confirm its values.`, "Confirm the document values")
  }
  if (extracted && extracted.totalPrice === null) {
    escalate("DOC-002", 3, "No total could be read in the attached document, so the supplier's total cannot be verified automatically.", "Compare the total with the document")
  }
  if (otherCurrency) {
    escalate("DOC-003", 3, `The document is in ${otherCurrency}, but the supplier typed ${currency}, so the amounts cannot be compared.`, "Ask the supplier which currency applies")
  }
  // Removing the total the model read counts as lowering it.
  if (extracted?.totalPrice && reviewed && cents(extracted.totalPrice) - cents(reviewed.totalPrice ?? 0) > 1) {
    const read = money(extracted.totalPrice, extracted.currency ?? currency)
    escalate(
      "DOC-004",
      3,
      reviewed.totalPrice === null
        ? `The document was read as ${read}, but the buyer removed that total.`
        : `The document was read as ${read}, but the buyer confirmed ${money(reviewed.totalPrice, reviewed.currency ?? currency)}.`,
      "Compare the total with the document",
    )
  }
  const documentTotal = documentTotals.length > 0 ? Math.max(...documentTotals) : typedTotal

  // ── Value: who signs, and how many quotations are needed ──
  const tier = APPROVAL_TIERS[currency]?.find((t) => total <= t.max) ?? null
  if (!tier) {
    escalate("ER-003", 3, `No approval tier is defined for ${currency}, so the value cannot be checked automatically.`, "Confirm the value and the number of quotations required")
  } else {
    escalate(
      tier.rule,
      tier.level,
      tier.level === 2
        ? `${money(total, currency)} is within the buyer's own approval limit.`
        : `${money(total, currency)} needs ${ROLES[tier.level]} approval and ${tier.quotes} quotations.`,
      tier.level === 2 ? "Buyer confirms the award" : `Obtain ${ROLES[tier.level]} sign-off`,
    )
    if (quotesReceived < tier.quotes) {
      escalate(tier.rule, tier.level, `Only ${quotesReceived} of ${tier.quotes} required quotations received.`, "Collect more quotations or approve the deviation")
    }
  }

  // ── Budget ──
  const budget = data.budget
  if (budget && budget.currency.toUpperCase() === currency && (budget.type !== "per_unit" || data.quantity)) {
    const limit = budget.type === "per_unit" ? budget.amount * (data.quantity ?? 1) : budget.amount
    const gap = total - limit
    if (gap > 0) {
      escalate("ER-001", gap > 500000 ? 5 : gap > 100000 ? 4 : 3, `Quotation is ${money(gap, currency)} over the ${money(limit, currency)} budget.`, "Increase the budget or renegotiate")
    }
  }

  // ── Delivery ──
  if (data.deliveryDate && quotation.leadTimeDays != null) {
    const due = Date.parse(data.deliveryDate)
    const arrival = Date.parse(today.toISOString().slice(0, 10)) + quotation.leadTimeDays * DAY_MS
    if (arrival > due) {
      escalate("ER-004", 4, `${quotation.leadTimeDays}-day lead time misses the ${data.deliveryDate} delivery date by ${Math.round((arrival - due) / DAY_MS)} day(s).`, "Negotiate faster delivery or move the date")
    }
  }

  // ── Constraints and category risk ──
  if (/residency|sovereign/.test(constraints)) {
    escalate("ER-005", 5, "The request has a data residency constraint.", "Run a data residency review before award")
  }
  if (/\besg\b|sustainab/.test(constraints)) {
    escalate("ER-005", 5, "The request has an ESG or sustainability requirement.", "Check the supplier's ESG evidence")
  }
  if (category.includes("influencer")) {
    escalate("ER-007", 6, "Influencer campaigns carry brand-safety risk.", "Complete a brand-safety review")
  }

  // ── Supplier ──
  const blockedReason =
    supplier.status === "BLACKLISTED" ? `${supplier.name} is restricted and cannot be selected.` : null
  if (blockedReason) {
    escalate("ER-002", 3, blockedReason, "Select a compliant supplier")
  }

  // ── Arithmetic ──
  const quantity = data.quantity ?? 0
  const expected = Number(quotation.unitPrice) * quantity
  // Unit prices are rounded to cents, so allow half a cent per unit.
  const totalMismatch = quantity > 0 && Math.abs(typedTotal - expected) > quantity * 0.005 + 0.01

  escalations.sort((a, b) => b.level - a.level)

  return {
    assessedTotal: total,
    tier: tier && { rule: tier.rule, quotesRequired: tier.quotes },
    quotesReceived,
    escalations,
    notes: [
      ...(Math.abs(cents(documentTotal) - cents(typedTotal)) > 1
        ? [{ rule: "DOC-005", text: `The document states ${money(documentTotal, currency)}, but the supplier typed ${money(typedTotal, currency)}. Limits use the higher amount.` }]
        : []),
      ...CATEGORY_RULES.filter((r) => r.match.test(category) && (r.applies?.(data.quantity, total) ?? true)),
      ...COUNTRY_RULES.filter((r) => r.countries.includes(country)),
    ]
      .map(({ rule, text }) => ({ rule, text }))
      .concat(totalMismatch ? [{ rule: "TOTAL", text: `The typed total is ${money(typedTotal, currency)}, but ${quantity} units at ${money(Number(quotation.unitPrice), currency)} come to ${money(expected, currency)}. Ask the supplier what the difference covers.` }] : []),
    requiresApproval: escalations.some((e) => e.level >= 3),
    blockedReason,
  }
}
