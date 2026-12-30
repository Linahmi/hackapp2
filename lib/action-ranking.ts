/**
 * Decides what a user should do next, and in which order.
 * Three steps: detect business events, turn them into candidate actions, score and explain those.
 * Pure and deterministic: no database, no network, no LLM. `today` is always passed in.
 */

import {
  calendarDaysUntil,
  DAY_MS,
  daysBetween,
  detectEvents,
  documentState,
  easiestOffer,
  formatMoney,
  isoDay,
  leadTime,
  LINK_EXPIRING_DAYS,
  linkExpiry,
  OFFER_EXPIRING_DAYS,
  policyFor,
  QUOTATION_CUTOFF_DAYS,
  requestData,
  supplierFact,
  titleFact,
  typedConflicts,
  usableOffers,
  type ActionSnapshot,
  type BusinessEvent,
  type BusinessEventKind,
  type Fact,
  type Offer,
  type OwnRequest,
  type SnapshotMessage,
  type SnapshotRequest,
} from "@/lib/business-events"
import { evaluateAwardPolicy, type PolicyEvaluation } from "@/lib/procurement-policy"
import { documentFieldLabels, type DocumentField } from "@/lib/quotation-checks"

export { CHASE_AFTER_DAYS, LINK_EXPIRED_CUTOFF_DAYS, LINK_EXPIRING_DAYS, QUOTATION_CUTOFF_DAYS, UNANSWERED_STATUSES, type ActionSnapshot } from "@/lib/business-events"

// ── Tuning: every weight is here, every detection threshold is in lib/business-events.ts ──

/** Stored with the feedback. Change it with every change to the detection, the candidates or the scores. */
export const RANKER_VERSION = "events-2"

/** Points per factor. They add up to 100. */
export const WEIGHTS = { money: 35, urgency: 35, blocking: 30 } as const

/** Something that has waited this long gets full urgency. */
export const FULL_URGENCY_DAYS = 14
/** A requested delivery date starts to add urgency this many days ahead. */
export const DELIVERY_HORIZON_DAYS = 30

/** How much other work waits for the action, from 0 to 1. */
const BLOCKING = {
  approval: [1, "The award is on hold until you decide."],
  conflict: [0.8, "The figures disagree, so the award would rest on an unclear amount."],
  unconfirmed: [0.7, "The award would rest on figures nobody has confirmed."],
  expired: [0.6, "The supplier cannot answer until the link is extended."],
  lapsing: [0.6, "After that date the supplier may change or withdraw the offer."],
  late: [0.6, "No offer received so far can arrive in time."],
  collect: [0.5, "Awarding now would need an exception to the quotation rule."],
  incomplete: [0.5, "The offer cannot be judged without this information."],
  duplicate: [0.4, "Awarding both requests could buy the same thing twice."],
  expiring: [0.4, "The supplier will soon be unable to answer."],
  chase: [0.3, "The supplier can still answer without your help."],
} as const satisfies Record<string, readonly [number, string]>

/** The policy sends amounts it has no tier for to level 3, so they rank there too. */
const UNKNOWN_AMOUNT_LEVEL = 3

// ── Types ──

export type ActionKind =
  | "chase_rfq"
  | "review_quotation"
  | "decide_approval"
  | "collect_quotation"
  | "extend_link"
  | "decide_offer"
  | "ask_supplier"
  | "find_alternatives"
  | "compare_requests"
/** `share` is the computed input, from 0 to 1. `points` is that share of `max`, rounded. */
export type ActionFactor = { name: keyof typeof WEIGHTS; share: number; points: number; max: number; text: string }

export type RankedAction = {
  /** Changes only when the situation behind the action changes. */
  key: string
  kind: ActionKind
  /** The business event that caused the action. */
  event: BusinessEventKind
  requestId: string
  requestTitle: string
  reason: string
  /** 0 to 100: the sum of the factors' points. */
  score: number
  factors: ActionFactor[]
  /** The stored values behind the reason and the factors. */
  facts: Fact[]
  /** When the action started to wait. */
  since: Date
  /** Where the primary action leads. Null for extend_link, which is a button. */
  href: string | null
  /** Only for extend_link. */
  rfqMessageId?: string
}

// ── Scoring ──

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`
const inDays = (n: number) => (n === 0 ? "today" : `in ${days(n)}`)

/** One factor's input, its explanation, and the facts the explanation uses. */
type Share = readonly [share: number, text: string, facts?: Fact[]]

function factor(name: ActionFactor["name"], [value, text]: Share): ActionFactor {
  const share = Math.min(1, Math.max(0, value))
  return { name, share, points: Math.round(share * WEIGHTS[name]), max: WEIGHTS[name], text }
}

/**
 * Money is compared by approval tier, because the policy defines matching tiers per
 * currency and there are no exchange rates here.
 */
function moneyShare(policy: PolicyEvaluation, currency: string, basis: string, facts: Fact[]): Share {
  const level = policy.tier && policy.escalations.find((e) => e.rule === policy.tier?.rule)?.level
  const share = ((level || UNKNOWN_AMOUNT_LEVEL) - 2) / 4
  const amount = formatMoney(policy.assessedTotal, currency)
  return [share, level ? `${basis}, ${amount}, is in approval tier ${level - 1} of 5.` : `${basis} is ${amount}, and no approval tier exists for that currency.`, facts]
}

function offerMoney({ quotation, policy }: Offer, typedBasis = "The amount"): Share {
  const { currency, document, id, supplier, totalPrice } = quotation
  // The policy uses the highest total it knows, which may come from the document.
  const source =
    policy.assessedTotal === Number(totalPrice) ? null : document.reviewed && Math.round((document.reviewed.totalPrice ?? 0) * 100) === Math.round(policy.assessedTotal * 100) ? "reviewed" : "extracted"
  if (!source) {
    return moneyShare(policy, currency, typedBasis, [supplierFact("quotation", quotation), { path: `quotation:${id}.totalPrice`, value: totalPrice, text: `${supplier.name} typed a total of ${formatMoney(Number(totalPrice), currency)}.` }])
  }
  const basis = source === "reviewed" ? "The amount in the confirmed document" : document.reviewed ? "The amount first read from the document" : "The amount read from the document, not confirmed yet"
  return moneyShare(policy, currency, basis, [
    supplierFact("quotation", quotation),
    { path: `quotation:${id}.document.${source}.totalPrice`, value: document[source]!.totalPrice, text: `${basis}: ${formatMoney(policy.assessedTotal, currency)}.` },
  ])
}

function requestMoney(request: OwnRequest, offers: Offer[], today: Date): Share {
  const { budget, quantity } = requestData(request)
  const perUnit = budget?.type === "per_unit"
  const amount = (budget?.amount ?? 0) * (perUnit ? (quantity ?? 0) : 1)
  if (!budget?.currency || !(amount > 0)) {
    const easiest = easiestOffer(offers)
    return easiest ? offerMoney(easiest, "The lowest quotation") : [(UNKNOWN_AMOUNT_LEVEL - 2) / 4, "No amount is known yet."]
  }
  const policy = evaluateAwardPolicy({
    document: { attached: false, extracted: null, reviewed: null },
    quotation: { currency: budget.currency, leadTimeDays: null, totalPrice: String(amount), unitPrice: "0" },
    quotesReceived: 0,
    request: null,
    supplier: { name: "", status: "ACTIVE" },
    today,
  })
  const path = `request:${request.id}.structuredData`
  return moneyShare(policy, budget.currency, "The budget", [
    { path: `${path}.budget.amount`, value: budget.amount!, text: `Budget: ${formatMoney(budget.amount!, budget.currency)}${perUnit ? " per unit" : ""}.` },
    ...(perUnit ? [{ path: `${path}.quantity`, value: quantity!, text: `Quantity: ${quantity} units.` }] : []),
  ])
}

const morePressing = (a: Share, b: Share | null) => (b && b[0] > a[0] ? b : a)

function deliveryUrgency(request: SnapshotRequest, today: Date): Share | null {
  const { deliveryDate } = requestData(request)
  const due = Date.parse(deliveryDate ?? "")
  if (Number.isNaN(due)) return null
  const left = Math.ceil((due - today.getTime()) / DAY_MS)
  return [
    1 - left / DELIVERY_HORIZON_DAYS,
    left < 0 ? `The requested delivery date passed ${days(-left)} ago.` : `Delivery is requested ${inDays(Math.abs(left))}.`,
    [{ path: `request:${request.id}.structuredData.deliveryDate`, value: deliveryDate!, text: `Delivery is requested by ${deliveryDate}.` }],
  ]
}

const waiting = (since: Date, today: Date): Share => {
  const age = daysBetween(since, today)
  return [age / FULL_URGENCY_DAYS, `Waiting for ${days(age)}.`]
}

function offerExpiry(expiring: { left: number; confirmed: boolean } | null): Share | null {
  if (!expiring) return null
  const { confirmed, left } = expiring
  return [1 - left / (OFFER_EXPIRING_DAYS + 1), confirmed ? `The offer expires ${inDays(left)}.` : `The document seems to say that the offer expires ${inDays(left)}. Nobody has confirmed that yet.`]
}

// ── Emails the user can send ──

function mailLink(message: SnapshotMessage, subject: string, paragraphs: string[]) {
  const to = encodeURIComponent(message.supplierEmail).replace("%40", "@")
  return `mailto:${to}?subject=${encodeURIComponent(`${subject}: ${message.subject}`)}&body=${encodeURIComponent(["Hello,", ...paragraphs, "Thank you"].join("\r\n\r\n"))}`
}

const reminderLink = (message: SnapshotMessage, title: string) =>
  mailLink(message, "Reminder", [
    `We have not received your quotation for "${title}" yet.`,
    "You can still submit it with the secure link in our original email. If you do not plan to quote, a short reply is enough.",
  ])

const QUESTIONS: Partial<Record<DocumentField, string>> = {
  totalPrice: "What is the total price, and what does it include?",
  leadTimeDays: "How many days after the order can you deliver?",
  validUntil: "Until which date is the offer valid?",
}

// ── Candidates ──

type Candidate = Pick<RankedAction, "key" | "kind" | "reason" | "href" | "rfqMessageId"> & {
  money: Share
  urgency: Share
  blocking: Share
  /** Facts of other events that the texts use. */
  facts?: Fact[]
}

/** One request with what several of its events need, computed once. */
type Context = { request: OwnRequest; offers: Offer[]; money: Share }

/** Turns one event into the action it calls for. Null when the event needs no action, or when another action covers it. */
function candidateFor(
  event: BusinessEvent,
  related: (kind: BusinessEventKind) => BusinessEvent | undefined,
  { approvals, contexts }: { approvals: Map<string, ActionSnapshot["approvals"][number]>; contexts: Map<string, Context> },
  today: Date,
): Candidate | null {
  const { id } = event.subject

  if (event.kind === "approval_waiting") {
    const { createdAt, quotation, request } = approvals.get(id)!
    return {
      key: `decide_approval:${id}`,
      kind: "decide_approval",
      reason: `The choice of ${quotation.supplier.name} needs your approval.`,
      href: "/approvals",
      money: offerMoney({ quotation, policy: policyFor(quotation, 1, request, today) }),
      urgency: waiting(createdAt, today),
      blocking: BLOCKING.approval,
    }
  }

  const { request, offers, money: requestAmount } = contexts.get(event.requestId)!
  const compare = `/requests/${request.id}/compare`

  // ── About one quotation ──
  if (event.subject.type === "quotation") {
    const offer = offers.find((o) => o.quotation.id === id)!
    const { quotation } = offer
    const name = quotation.supplier.name
    const { attached, extracted, reviewed } = quotation.document
    const expiringEvent = related("offer_expiring")
    const state = documentState(quotation)
    const expiry = offerExpiry(expiringEvent && state ? { left: calendarDaysUntil(state.values.validUntil!, today), confirmed: !!reviewed } : null)
    const money = offerMoney(offer)
    const conflict = related("document_conflict")
    // Checking the document comes first: until then the other events rest on doubtful values.
    const needsReview = attached && (!reviewed || !!conflict)

    if (event.kind === (conflict ? "document_conflict" : "quotation_received") && needsReview) {
      const conflicts = conflict ? typedConflicts(quotation, state!.values, today) : []
      const labels = conflicts.map((f) => documentFieldLabels[f]).join(", ")
      const [key, reason] = reviewed
        ? [`conflict:${conflicts.map((f) => `${f}=${reviewed[f]}`).join(",")}`, `The confirmed document from ${name} differs from what they typed: ${labels}.`]
        : conflict
          ? ["unconfirmed", `The values read from the document of ${name} are not confirmed yet, and seem to differ from what they typed: ${labels}.`]
          : extracted
            ? ["unconfirmed", `The values read from the document of ${name} are not confirmed yet.`]
            : ["unread", `The document attached by ${name} has not been checked yet.`]
      return {
        key: `review_quotation:${id}:${key}`,
        kind: "review_quotation",
        reason,
        href: compare,
        money,
        urgency: morePressing(waiting(quotation.submittedAt, today), expiry),
        blocking: conflict ? BLOCKING.conflict : BLOCKING.unconfirmed,
        facts: expiringEvent?.facts,
      }
    }
    if (needsReview) return null

    if (event.kind === "offer_expiring") {
      const { validUntil } = state!.values
      return {
        key: `decide_offer:${id}:${validUntil}`,
        kind: "decide_offer",
        reason: `The offer from ${name} expires ${inDays(calendarDaysUntil(validUntil!, today))}, on ${validUntil}.`,
        href: compare,
        money,
        urgency: expiry!,
        blocking: BLOCKING.lapsing,
      }
    }

    if (event.kind === "document_incomplete") {
      const missing = event.facts.flatMap(({ path, value }) => (value === null ? [path.split(".").at(-1) as DocumentField] : []))
      const message = request.messages.find((m) => m.supplierId === quotation.supplierId)
      return {
        key: `ask_supplier:${id}:${missing.join(",")}`,
        kind: "ask_supplier",
        reason: `The confirmed document from ${name} does not state: ${missing.map((f) => documentFieldLabels[f]).join(", ")}.`,
        href: message
          ? mailLink(message, "Question", [`Thank you for your quotation for "${request.title}". Some information is missing:`, missing.map((f) => `- ${QUESTIONS[f]}`).join("\r\n")])
          : compare,
        money,
        urgency: waiting(quotation.submittedAt, today),
        blocking: BLOCKING.incomplete,
      }
    }
    return null
  }

  // ── About one silent supplier ──
  if (event.subject.type === "message") {
    const message = request.messages.find((m) => m.id === id)!
    const { name } = message.supplier
    const expiresAt = linkExpiry(message)

    if (event.kind === "supplier_silent") {
      return {
        key: `chase_rfq:${id}:${expiresAt.toISOString()}`,
        kind: "chase_rfq",
        reason: `${name} has not answered the RFQ after ${days(daysBetween(message.sentAt!, today))}.`,
        href: reminderLink(message, request.title),
        money: requestAmount,
        urgency: waiting(message.sentAt!, today),
        blocking: BLOCKING.chase,
      }
    }
    const expired = expiresAt.getTime() <= today.getTime()
    const left = daysBetween(today, expiresAt)
    const ago = daysBetween(expiresAt, today)
    const when = expired ? (ago ? `expired ${days(ago)} ago` : "expired today") : left ? `expires in ${days(left)}` : "expires within a day"
    return {
      key: `extend_link:${id}:${expiresAt.toISOString()}`,
      kind: "extend_link",
      reason: `${name} has not answered, and their response link ${when}.`,
      href: null,
      rfqMessageId: id,
      money: requestAmount,
      urgency: [expired ? 1 : 1 - left / (LINK_EXPIRING_DAYS + 1), `The link ${when}.`],
      blocking: expired ? BLOCKING.expired : BLOCKING.expiring,
    }
  }

  // ── About the whole request ──
  if (event.kind === "quotes_missing") {
    const easiest = easiestOffer(offers)!
    const required = easiest.policy.tier!.quotesRequired
    const received = easiest.policy.quotesReceived
    return {
      key: `collect_quotation:${id}:${received}of${required}`,
      kind: "collect_quotation",
      reason: `Only ${received} of the ${required} suppliers required for this amount ${received === 1 ? "has" : "have"} quoted.`,
      href: compare,
      money: offerMoney(easiest),
      urgency: waiting(event.occurredAt, today),
      blocking: BLOCKING.collect,
    }
  }

  if (event.kind === "delivery_at_risk") {
    const { deliveryDate } = requestData(request)
    const [fastest] = offers
      .filter(({ quotation }) => daysBetween(quotation.submittedAt, today) <= QUOTATION_CUTOFF_DAYS)
      .map((offer) => ({ offer, lead: leadTime(offer.quotation)!.days }))
      .sort((a, b) => a.lead - b.lead || a.offer.policy.assessedTotal - b.offer.policy.assessedTotal)
    const late = fastest.lead - calendarDaysUntil(deliveryDate!, today)
    return {
      key: `find_alternatives:${event.key.slice("delivery_at_risk:".length)}`,
      kind: "find_alternatives",
      reason: `Ordered today, the fastest offer, from ${fastest.offer.quotation.supplier.name}, arrives ${days(late)} after the requested date, ${isoDay(new Date(Date.parse(deliveryDate!)))}.`,
      // The composer, not a search link: a search costs money and needs the user's own wording.
      href: "/",
      money: offerMoney(fastest.offer),
      urgency: [late / FULL_URGENCY_DAYS, `The fastest offer is ${days(late)} late.`],
      blocking: BLOCKING.late,
    }
  }

  // duplicate_need, the only kind left
  const earlier = contexts.get(event.key.split(":").at(-1)!)!.request
  return {
    key: `compare_requests:${id}:${earlier.id}`,
    kind: "compare_requests",
    reason: `"${request.title}" looks like the same need as "${earlier.title}", which you sent out earlier.`,
    href: `/requests/${earlier.id}/compare`,
    money: requestAmount,
    urgency: waiting(event.occurredAt, today),
    blocking: BLOCKING.duplicate,
    facts: [titleFact(earlier)],
  }
}

// ── Ranking ──

export function rankActions(snapshot: ActionSnapshot, today: Date): RankedAction[] {
  const events = detectEvents(snapshot, today)
  const bySubject = new Map(events.map((e) => [`${e.kind}:${e.subject.id}`, e]))
  const byId = {
    approvals: new Map(snapshot.approvals.map((a) => [a.id, a])),
    contexts: new Map(
      snapshot.requests.map((request) => {
        const offers = usableOffers(request, today)
        return [request.id, { request, offers, money: requestMoney(request, offers, today) }]
      }),
    ),
  }

  const actions = events.flatMap((event): RankedAction[] => {
    const candidate = candidateFor(event, (kind) => bySubject.get(`${kind}:${event.subject.id}`), byId, today)
    if (!candidate) return []
    const { money, urgency, blocking, facts = [], ...action } = candidate
    const request = event.kind === "approval_waiting" ? byId.approvals.get(event.subject.id)!.request : byId.contexts.get(event.requestId)!.request
    const shares = { money, urgency: morePressing(urgency, deliveryUrgency(request, today)), blocking }
    const factors = (["money", "urgency", "blocking"] as const).map((name) => factor(name, shares[name]))
    const evidence = [...event.facts, ...facts, ...(shares.money[2] ?? []), ...(shares.urgency[2] ?? [])]
    return [
      {
        ...action,
        event: event.kind,
        requestId: request.id,
        requestTitle: request.title,
        score: factors.reduce((sum, f) => sum + f.points, 0),
        factors,
        facts: [...new Map(evidence.map((f) => [f.path, f])).values()],
        since: event.occurredAt,
      },
    ]
  })

  // Equal scores: the longest wait first, then the key, so the order never depends on the input.
  return actions.sort((a, b) => b.score - a.score || a.since.getTime() - b.since.getTime() || (a.key < b.key ? -1 : 1))
}
