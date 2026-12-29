/**
 * Decides what a user should do next, and in which order.
 * Pure and deterministic: no database, no network, no LLM. `today` is always passed in.
 */

import type { MessageStatus, RequestStatus, SupplierStatus } from "@/db/procurement-schema"
import { evaluateAwardPolicy, type PolicyDocument, type PolicyEvaluation } from "@/lib/procurement-policy"
import { checkDocument, documentFieldLabels } from "@/lib/quotation-checks"

// ── Tuning: every weight and threshold is here ──

/** Points per factor. They add up to 100. */
export const WEIGHTS = { money: 35, urgency: 35, blocking: 30 } as const

/** Suppliers get this many days to answer before a reminder is suggested. */
export const CHASE_AFTER_DAYS = 5
/** From this many days before a link expires, extending it replaces chasing. */
export const LINK_EXPIRING_DAYS = 5
/** Cut-off for dead RFQs: with 30-day links, an RFQ is dropped about 44 days after it was sent. */
export const LINK_EXPIRED_CUTOFF_DAYS = 14
/** Quotations older than this no longer ask for work. */
export const QUOTATION_CUTOFF_DAYS = 90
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
  collect: [0.5, "Awarding now would need an exception to the quotation rule."],
  expiring: [0.4, "The supplier will soon be unable to answer."],
  chase: [0.3, "The supplier can still answer without your help."],
} as const satisfies Record<string, readonly [number, string]>

/** The policy sends amounts it has no tier for to level 3, so they rank there too. */
const UNKNOWN_AMOUNT_LEVEL = 3

/** Message statuses that mean "sent, and not answered yet". */
export const UNANSWERED_STATUSES: MessageStatus[] = ["QUEUED", "SENT", "DELIVERED", "OPENED"]

// ── Types ──

type SnapshotQuotation = {
  id: string
  currency: string
  document: PolicyDocument
  leadTimeDays: number | null
  moq: number | null
  submittedAt: Date
  supplier: { name: string; status: SupplierStatus }
  supplierId: string
  totalPrice: string
  unitPrice: string
}

type SnapshotRequest = { id: string; status: RequestStatus; structuredData: unknown; title: string }

export type ActionSnapshot = {
  /** Approvals waiting for this user. The request may belong to somebody else. */
  approvals: { id: string; createdAt: Date; quotation: SnapshotQuotation; request: SnapshotRequest }[]
  /** Requests this user owns. */
  requests: (SnapshotRequest & {
    /** A supplier is selected and that selection was not rejected. */
    hasActiveSelection: boolean
    messages: {
      id: string
      responseTokens: { expiresAt: Date; usedAt: Date | null }[]
      sentAt: Date | null
      status: MessageStatus
      subject: string
      supplier: { name: string; status: SupplierStatus }
      supplierEmail: string
      supplierId: string
    }[]
    quotations: SnapshotQuotation[]
  })[]
}

export type ActionKind = "chase_rfq" | "review_quotation" | "decide_approval" | "collect_quotation" | "extend_link"
export type ActionFactor = { name: keyof typeof WEIGHTS; points: number; max: number; text: string }

export type RankedAction = {
  /** Changes only when the situation behind the action changes. */
  key: string
  kind: ActionKind
  requestId: string
  requestTitle: string
  reason: string
  /** 0 to 100: the sum of the factors' points. */
  score: number
  factors: ActionFactor[]
  /** When the action started to wait. */
  since: Date
  /** Where the primary action leads. Null for extend_link, which is a button. */
  href: string | null
  /** Only for extend_link. */
  rfqMessageId?: string
}

// ── Helpers ──

const DAY_MS = 24 * 60 * 60 * 1000
const daysBetween = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / DAY_MS)
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`

type Share = readonly [share: number, text: string]

const factor = (name: ActionFactor["name"], [share, text]: Share): ActionFactor => ({
  name,
  points: Math.round(Math.min(1, Math.max(0, share)) * WEIGHTS[name]),
  max: WEIGHTS[name],
  text,
})

/**
 * Money is compared by approval tier, because the policy defines matching tiers per
 * currency and there are no exchange rates here.
 */
function moneyShare(policy: PolicyEvaluation | null, currency = "", basis = "The amount"): Share {
  const level = policy?.tier && policy.escalations.find((e) => e.rule === policy.tier?.rule)?.level
  const share = ((level || UNKNOWN_AMOUNT_LEVEL) - 2) / 4
  if (!policy) return [share, "No amount is known yet."]
  const amount = `${currency.toUpperCase()} ${policy.assessedTotal.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
  return [share, level ? `${basis}, ${amount}, is in approval tier ${level - 1} of 5.` : `${basis} is ${amount}, and no approval tier exists for that currency.`]
}

const policyFor = (quotation: SnapshotQuotation, quotesReceived: number, request: SnapshotRequest, today: Date) =>
  evaluateAwardPolicy({ document: quotation.document, quotation, quotesReceived, request: request.structuredData, supplier: quotation.supplier, today })

function budgetShare(request: SnapshotRequest, today: Date): Share | null {
  const { budget, quantity } = (request.structuredData ?? {}) as {
    budget?: { amount?: number; currency?: string; type?: string }
    quantity?: number
  }
  const amount = (budget?.amount ?? 0) * (budget?.type === "per_unit" ? (quantity ?? 0) : 1)
  if (!budget?.currency || !(amount > 0)) return null
  const policy = evaluateAwardPolicy({
    document: { attached: false, extracted: null, reviewed: null },
    quotation: { currency: budget.currency, leadTimeDays: null, totalPrice: String(amount), unitPrice: "0" },
    quotesReceived: 0,
    request: null,
    supplier: { name: "", status: "ACTIVE" },
    today,
  })
  return moneyShare(policy, budget.currency, "The budget")
}

/** The more pressing of the action's own clock and the requested delivery date. */
function urgencyShare(own: Share, request: SnapshotRequest, today: Date): Share {
  const { deliveryDate } = (request.structuredData ?? {}) as { deliveryDate?: string }
  const due = Date.parse(deliveryDate ?? "")
  if (Number.isNaN(due)) return own
  const left = Math.ceil((due - today.getTime()) / DAY_MS)
  const share = 1 - left / DELIVERY_HORIZON_DAYS
  if (share <= own[0]) return own
  return [share, left < 0 ? `The requested delivery date passed ${days(-left)} ago.` : left === 0 ? "Delivery is requested today." : `Delivery is requested in ${days(left)}.`]
}

const waiting = (since: Date, today: Date): Share => {
  const age = daysBetween(since, today)
  return [age / FULL_URGENCY_DAYS, `Waiting for ${days(age)}.`]
}

function reminderLink(message: ActionSnapshot["requests"][number]["messages"][number], title: string) {
  const body = [
    "Hello,",
    `We have not received your quotation for "${title}" yet.`,
    "You can still submit it with the secure link in our original email. If you do not plan to quote, a short reply is enough.",
    "Thank you",
  ].join("\r\n\r\n")
  const to = encodeURIComponent(message.supplierEmail).replace("%40", "@")
  return `mailto:${to}?subject=${encodeURIComponent(`Reminder: ${message.subject}`)}&body=${encodeURIComponent(body)}`
}

// ── Rules ──

export function rankActions({ approvals, requests }: ActionSnapshot, today: Date): RankedAction[] {
  const actions: RankedAction[] = []

  function add(
    request: SnapshotRequest,
    action: Pick<RankedAction, "key" | "kind" | "reason" | "since" | "href" | "rfqMessageId">,
    shares: { money: Share; urgency: Share; blocking: Share },
  ) {
    const factors = [
      factor("money", shares.money),
      factor("urgency", urgencyShare(shares.urgency, request, today)),
      factor("blocking", shares.blocking),
    ]
    actions.push({
      ...action,
      requestId: request.id,
      requestTitle: request.title,
      score: factors.reduce((sum, f) => sum + f.points, 0),
      factors,
    })
  }

  for (const { id, createdAt, quotation, request } of approvals) {
    if (request.status === "COMPLETED" || request.status === "CANCELLED") continue
    const policy = policyFor(quotation, 1, request, today)
    add(
      request,
      {
        key: `decide_approval:${id}`,
        kind: "decide_approval",
        reason: `The choice of ${quotation.supplier.name} needs your approval.`,
        since: createdAt,
        href: "/approvals",
      },
      { money: moneyShare(policy, quotation.currency), urgency: waiting(createdAt, today), blocking: BLOCKING.approval },
    )
  }

  for (const request of requests) {
    // Once a supplier is selected, nothing is left to collect, chase or review.
    if (request.hasActiveSelection || ["APPROVED", "COMPLETED", "CANCELLED"].includes(request.status)) continue

    const compare = `/requests/${request.id}/compare`
    const quotedBy = new Set(request.quotations.map((q) => q.supplierId))
    const offers = request.quotations
      .filter((q) => q.supplier.status !== "BLACKLISTED")
      .map((quotation) => ({ quotation, policy: policyFor(quotation, quotedBy.size, request, today) }))

    // ── review_quotation ──
    for (const { quotation, policy } of offers) {
      const { attached, extracted, reviewed } = quotation.document
      if (!attached || daysBetween(quotation.submittedAt, today) > QUOTATION_CUTOFF_DAYS) continue
      const name = quotation.supplier.name
      // Without quantity, validity and RFQ, only the comparison with the typed figures is left.
      const conflicts = reviewed
        ? checkDocument({ document: { ...reviewed, quantity: null, validUntil: null }, quotation, request: null, today }).map((c) => c.field)
        : []
      if (reviewed && conflicts.length === 0) continue
      const [state, reason] = reviewed
        ? [
            `conflict:${conflicts.map((f) => `${f}=${reviewed[f]}`).join(",")}`,
            `The confirmed document from ${name} differs from what they typed: ${conflicts.map((f) => documentFieldLabels[f]).join(", ")}.`,
          ]
        : extracted
          ? ["unconfirmed", `The values read from the document of ${name} are not confirmed yet.`]
          : ["unread", `The document attached by ${name} has not been checked yet.`]
      add(
        request,
        { key: `review_quotation:${quotation.id}:${state}`, kind: "review_quotation", reason, since: quotation.submittedAt, href: compare },
        {
          money: moneyShare(policy, quotation.currency),
          urgency: waiting(quotation.submittedAt, today),
          blocking: reviewed ? BLOCKING.conflict : BLOCKING.unconfirmed,
        },
      )
    }

    // ── collect_quotation: no offer can be awarded with the quotations received so far ──
    const easiest = offers
      .filter(({ policy }) => policy.tier)
      .sort((a, b) => a.policy.tier!.quotesRequired - b.policy.tier!.quotesRequired || a.policy.assessedTotal - b.policy.assessedTotal)[0]
    const required = easiest?.policy.tier?.quotesRequired ?? 0
    const latest = new Date(Math.max(...request.quotations.map((q) => q.submittedAt.getTime())))
    if (quotedBy.size < required && daysBetween(latest, today) <= QUOTATION_CUTOFF_DAYS) {
      add(
        request,
        {
          key: `collect_quotation:${request.id}:${quotedBy.size}of${required}`,
          kind: "collect_quotation",
          reason: `Only ${quotedBy.size} of the ${required} suppliers required for this amount ${quotedBy.size === 1 ? "has" : "have"} quoted.`,
          since: latest,
          href: compare,
        },
        { money: moneyShare(easiest.policy, easiest.quotation.currency), urgency: waiting(latest, today), blocking: BLOCKING.collect },
      )
    }

    // ── chase_rfq or extend_link, never both, and once per supplier ──
    const contacted = new Set(quotedBy)
    const newestFirst = [...request.messages].sort((a, b) => (b.sentAt?.getTime() ?? 0) - (a.sentAt?.getTime() ?? 0) || (a.id < b.id ? -1 : 1))
    for (const message of newestFirst) {
      const { sentAt, supplier, supplierId } = message
      if (!sentAt || !UNANSWERED_STATUSES.includes(message.status) || supplier.status === "BLACKLISTED" || contacted.has(supplierId)) continue
      contacted.add(supplierId)
      if (message.responseTokens.length === 0 || message.responseTokens.some((t) => t.usedAt)) continue

      const expiresAt = new Date(Math.max(...message.responseTokens.map((t) => t.expiresAt.getTime())))
      const msLeft = expiresAt.getTime() - today.getTime()
      const money = budgetShare(request, today) ?? moneyShare(easiest?.policy ?? null, easiest?.quotation.currency, "The lowest quotation")

      if (msLeft > LINK_EXPIRING_DAYS * DAY_MS) {
        const waited = daysBetween(sentAt, today)
        if (waited < CHASE_AFTER_DAYS) continue
        add(
          request,
          {
            key: `chase_rfq:${message.id}:${expiresAt.toISOString()}`,
            kind: "chase_rfq",
            reason: `${supplier.name} has not answered the RFQ after ${days(waited)}.`,
            since: sentAt,
            href: reminderLink(message, request.title),
          },
          { money, urgency: waiting(sentAt, today), blocking: BLOCKING.chase },
        )
        continue
      }

      if (msLeft < -LINK_EXPIRED_CUTOFF_DAYS * DAY_MS) continue
      const expired = msLeft <= 0
      const left = Math.floor(msLeft / DAY_MS)
      const ago = daysBetween(expiresAt, today)
      const when = expired ? (ago ? `expired ${days(ago)} ago` : "expired today") : left ? `expires in ${days(left)}` : "expires within a day"
      add(
        request,
        {
          key: `extend_link:${message.id}:${expiresAt.toISOString()}`,
          kind: "extend_link",
          reason: `${supplier.name} has not answered, and their response link ${when}.`,
          since: sentAt,
          href: null,
          rfqMessageId: message.id,
        },
        {
          money,
          urgency: [expired ? 1 : 1 - left / (LINK_EXPIRING_DAYS + 1), `The link ${when}.`],
          blocking: expired ? BLOCKING.expired : BLOCKING.expiring,
        },
      )
    }
  }

  // Equal scores: the longest wait first, then the key, so the order never depends on the input.
  return actions.sort((a, b) => b.score - a.score || a.since.getTime() - b.since.getTime() || (a.key < b.key ? -1 : 1))
}
