/**
 * Business events: facts that just became true and may need a decision.
 * Shared contract of Phase 3. Detection is pure: no database, no network, no LLM.
 */

import type { MessageStatus, RequestStatus, SupplierStatus } from "@/db/procurement-schema"
import { evaluateAwardPolicy, type PolicyDocument, type PolicyEvaluation } from "@/lib/procurement-policy"
import { checkDocument, documentFieldLabels, type DocumentField, type DocumentValues } from "@/lib/quotation-checks"

export type BusinessEventKind =
  | "quotation_received"
  | "document_conflict"
  | "document_incomplete"
  | "offer_expiring"
  | "delivery_at_risk"
  | "supplier_silent"
  | "response_link_expiring"
  | "approval_waiting"
  | "quotes_missing"
  | "duplicate_need"

/** One checkable fact. `path` names the stored value it came from, such as "quotation:q1.totalPrice". */
export type Fact = { path: string; value: string | number | null; text: string }

export type BusinessEvent = {
  /** Changes only when the situation behind the event changes. */
  key: string
  kind: BusinessEventKind
  requestId: string
  subject: { type: "approval" | "message" | "quotation" | "request"; id: string }
  /** When the waiting started: the email was sent, the quotation arrived or the approval was asked for. */
  occurredAt: Date
  facts: Fact[]
}

// ── Thresholds ──

/** Suppliers get this many days to answer before they count as silent. */
export const CHASE_AFTER_DAYS = 5
/** From this many days before a link expires, extending it replaces chasing. */
export const LINK_EXPIRING_DAYS = 5
/** Cut-off for dead RFQs: with 30-day links, an RFQ is dropped about 44 days after it was sent. */
export const LINK_EXPIRED_CUTOFF_DAYS = 14
/** Quotations older than this no longer ask for work. */
export const QUOTATION_CUTOFF_DAYS = 90
/** An offer that is valid for this many more days, or fewer, needs a decision. */
export const OFFER_EXPIRING_DAYS = 7
/** Two RFQs for the same need count as a duplicate when both were sent within this many days. Later ones are repeat orders. */
export const DUPLICATE_WINDOW_DAYS = 30

/** Message statuses that mean "sent, and not answered yet". */
export const UNANSWERED_STATUSES: MessageStatus[] = ["QUEUED", "SENT", "DELIVERED", "OPENED"]

// ── Snapshot ──

export type SnapshotQuotation = {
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

export type SnapshotMessage = {
  id: string
  responseTokens: { expiresAt: Date; usedAt: Date | null }[]
  sentAt: Date | null
  status: MessageStatus
  subject: string
  supplier: { name: string; status: SupplierStatus }
  supplierEmail: string
  supplierId: string
}

export type SnapshotRequest = { id: string; status: RequestStatus; structuredData: unknown; title: string }

export type OwnRequest = SnapshotRequest & {
  /** A supplier is selected and that selection was not rejected. */
  hasActiveSelection: boolean
  messages: SnapshotMessage[]
  quotations: SnapshotQuotation[]
}

export type ActionSnapshot = {
  /** Approvals waiting for this user. The request may belong to somebody else. */
  approvals: { id: string; createdAt: Date; quotation: SnapshotQuotation; request: SnapshotRequest }[]
  /** Requests this user owns. */
  requests: OwnRequest[]
}

// ── Shared helpers ──

export const DAY_MS = 24 * 60 * 60 * 1000
export const daysBetween = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / DAY_MS)
/** Calendar days until an ISO date: 0 on the day itself. */
export const calendarDaysUntil = (date: string, today: Date) => Math.round((Date.parse(date) - Date.parse(isoDay(today))) / DAY_MS)
export const isoDay = (date: Date) => date.toISOString().slice(0, 10)
export const formatMoney = (amount: number, currency: string) =>
  `${currency.toUpperCase()} ${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`

type RequestData = {
  budget?: { amount?: number; currency?: string; type?: string }
  deliveryDate?: string
  locationCountry?: string
  quantity?: number
  resourceType?: string
}
export const requestData = (request: SnapshotRequest) => (request.structuredData ?? {}) as RequestData

export const policyFor = (quotation: SnapshotQuotation, quotesReceived: number, request: SnapshotRequest, today: Date) =>
  evaluateAwardPolicy({ document: quotation.document, quotation, quotesReceived, request: request.structuredData, supplier: quotation.supplier, today })

export type Offer = { quotation: SnapshotQuotation; policy: PolicyEvaluation }

/** The quotations that could be awarded. */
export function usableOffers(request: OwnRequest, today: Date): Offer[] {
  const quotedBy = new Set(request.quotations.map((q) => q.supplierId))
  return request.quotations
    .filter((q) => q.supplier.status !== "BLACKLISTED")
    .map((quotation) => ({ quotation, policy: policyFor(quotation, quotedBy.size, request, today) }))
}

/** The offer that needs the fewest quotations, and the cheapest of those. */
export const easiestOffer = (offers: Offer[]): Offer | undefined =>
  offers
    .filter(({ policy }) => policy.tier)
    .sort((a, b) => a.policy.tier!.quotesRequired - b.policy.tier!.quotesRequired || a.policy.assessedTotal - b.policy.assessedTotal)[0]

export const linkExpiry = (message: SnapshotMessage) => new Date(Math.max(...message.responseTokens.map((t) => t.expiresAt.getTime())))

/** What the document says: the buyer's confirmed values, or else what the model read. */
export function documentState({ document }: SnapshotQuotation): { source: "reviewed" | "extracted"; values: DocumentValues } | null {
  if (!document.attached) return null
  if (document.reviewed) return { source: "reviewed", values: document.reviewed }
  return document.extracted && { source: "extracted", values: document.extracted }
}

/** Fields where the document and the supplier's typed figures disagree. */
export const typedConflicts = (quotation: SnapshotQuotation, values: DocumentValues, today: Date): DocumentField[] =>
  // Without quantity, validity and RFQ, only the comparison with the typed figures is left.
  checkDocument({ document: { ...values, quantity: null, validUntil: null }, quotation, request: null, today }).map((c) => c.field)

/** A confirmed value beats the typed one, which beats an unconfirmed one. */
export function leadTime(quotation: SnapshotQuotation): { days: number; fact: Fact } | null {
  const { extracted, reviewed } = quotation.document.attached ? quotation.document : { extracted: null, reviewed: null }
  const [days, field, note] =
    reviewed?.leadTimeDays != null
      ? [reviewed.leadTimeDays, "document.reviewed.leadTimeDays", ""]
      : quotation.leadTimeDays != null
        ? [quotation.leadTimeDays, "leadTimeDays", ""]
        : [extracted?.leadTimeDays ?? null, "document.extracted.leadTimeDays", " (read from the document, not confirmed yet)"]
  if (days === null) return null
  return { days, fact: { path: `quotation:${quotation.id}.${field}`, value: days, text: `Lead time of ${quotation.supplier.name}: ${days} day${days === 1 ? "" : "s"}${note}.` } }
}

/** The stored value a fact's path points to. Undefined when it does not exist. Dates become ISO strings. */
export function snapshotValue({ approvals, requests }: ActionSnapshot, path: string): unknown {
  const [, type, id, fields] = /^(\w+):([^.]+)\.(.+)$/.exec(path) ?? []
  const all: Record<string, { id: string }[]> = {
    approval: approvals,
    message: requests.flatMap((r) => r.messages),
    quotation: [...requests.flatMap((r) => r.quotations), ...approvals.map((a) => a.quotation)],
    request: [...requests, ...approvals.map((a) => a.request)],
  }
  const value = fields?.split(".").reduce<unknown>((at, field) => (at as Record<string, unknown> | null | undefined)?.[field], all[type]?.find((e) => e.id === id))
  return value instanceof Date ? value.toISOString() : value
}

// ── Facts ──

export const supplierFact = (type: "message" | "quotation", { id, supplier }: SnapshotMessage | SnapshotQuotation): Fact => ({
  path: `${type}:${id}.supplier.name`,
  value: supplier.name,
  text: `Supplier: ${supplier.name}.`,
})
const receivedFact = ({ id, submittedAt, supplier }: SnapshotQuotation): Fact => ({
  path: `quotation:${id}.submittedAt`,
  value: submittedAt.toISOString(),
  text: `The quotation from ${supplier.name} arrived on ${isoDay(submittedAt)}.`,
})
export const titleFact = ({ id, title }: SnapshotRequest): Fact => ({ path: `request:${id}.title`, value: title, text: `Request: "${title}".` })
const firstSent = ({ messages }: OwnRequest) =>
  messages.filter((m) => m.sentAt).sort((a, b) => a.sentAt!.getTime() - b.sentAt!.getTime() || (a.id < b.id ? -1 : 1))[0] as (SnapshotMessage & { sentAt: Date }) | undefined
const sentFact = ({ id, sentAt }: SnapshotMessage & { sentAt: Date }): Fact => ({
  path: `message:${id}.sentAt`,
  value: sentAt.toISOString(),
  text: `The RFQ was sent on ${isoDay(sentAt)}.`,
})

// ── Same need ──

const singular = (word: string) =>
  word.length <= 3 || /(ss|us|is)$/.test(word) ? word : word.replace(/ies$/, "y").replace(/(ch|sh|x|ss)es$/, "$1").replace(/s$/, (s, at) => (word[at - 1] === "s" ? s : ""))
const words = (text: string) => (text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]+/gu) ?? []).map(singular)

/**
 * "Chairs" and "office chair" are the same need, "laptop" and "laptop bag" are not: the last word names the thing,
 * and one side may add one word.
 * shortcut: compares words only, so synonyms and other languages are missed. Use embeddings when that matters.
 */
export function sameNeed(a: SnapshotRequest, b: SnapshotRequest): boolean {
  const [dataA, dataB] = [requestData(a), requestData(b)]
  if (dataA.locationCountry && dataB.locationCountry && dataA.locationCountry.toLowerCase() !== dataB.locationCountry.toLowerCase()) return false
  const typed = !!dataA.resourceType && !!dataB.resourceType
  const [short, long] = (typed ? [words(dataA.resourceType!), words(dataB.resourceType!)] : [words(a.title), words(b.title)]).sort((x, y) => x.length - y.length)
  // Titles are free text, so there every word has to match.
  return short.length > 0 && short.at(-1) === long.at(-1) && long.length - short.length <= (typed ? 1 : 0) && short.every((w) => long.includes(w))
}

// ── Detection ──

export function detectEvents({ approvals, requests }: ActionSnapshot, today: Date): BusinessEvent[] {
  const events: BusinessEvent[] = []
  const emit = (kind: BusinessEventKind, requestId: string, type: BusinessEvent["subject"]["type"], id: string, state: string, occurredAt: Date, facts: Fact[]) =>
    events.push({ key: [kind, id, state].filter(Boolean).join(":"), kind, requestId, subject: { type, id }, occurredAt, facts })

  for (const { id, createdAt, quotation, request } of approvals) {
    if (request.status === "COMPLETED" || request.status === "CANCELLED") continue
    emit("approval_waiting", request.id, "approval", id, "", createdAt, [
      { path: `approval:${id}.createdAt`, value: createdAt.toISOString(), text: `Approval was requested on ${isoDay(createdAt)}.` },
      supplierFact("quotation", quotation),
    ])
  }

  // Once a supplier is selected, nothing is left to collect, chase or review.
  const open = requests.filter((r) => !r.hasActiveSelection && !["APPROVED", "COMPLETED", "CANCELLED"].includes(r.status))
  const lateRequests = new Set<string>()

  for (const request of open) {
    const { deliveryDate } = requestData(request)
    // NaN without a readable date, which fails every comparison below.
    const daysLeft = calendarDaysUntil(deliveryDate ?? "", today)
    const deliveryFact: Fact = { path: `request:${request.id}.structuredData.deliveryDate`, value: deliveryDate ?? null, text: `Delivery is requested by ${deliveryDate}.` }
    const offers = usableOffers(request, today)
    const recent = offers.filter(({ quotation }) => daysBetween(quotation.submittedAt, today) <= QUOTATION_CUTOFF_DAYS)

    // ── Quotations and their documents ──
    for (const { quotation } of recent) {
      const { document, id, supplier } = quotation
      const base = [supplierFact("quotation", quotation), receivedFact(quotation)]
      const state = documentState(quotation)
      emit("quotation_received", request.id, "quotation", id, "", quotation.submittedAt, [
        ...base,
        ...(document.attached && !document.extracted && !document.reviewed ? [{ path: `quotation:${id}.document.extracted`, value: null, text: "The attached document has not been read yet." }] : []),
        ...(state?.source === "extracted" ? [{ path: `quotation:${id}.document.reviewed`, value: null, text: "Nobody has confirmed the values read from the document yet." }] : []),
      ])
      if (!state) continue

      const { source, values } = state
      const confirmed = source === "reviewed"
      const says = confirmed ? "The confirmed document says" : "The document seems to say (not confirmed yet)"
      const documentFact = (field: DocumentField, text: string): Fact => ({ path: `quotation:${id}.document.${source}.${field}`, value: values[field], text })

      const conflicts = typedConflicts(quotation, values, today)
      if (conflicts.length > 0) {
        emit("document_conflict", request.id, "quotation", id, `${source}:${conflicts.map((f) => `${f}=${values[f]}`).join(",")}`, quotation.submittedAt, [
          ...base,
          ...conflicts.flatMap((field) => [
            documentFact(field, `${says}: ${documentFieldLabels[field]} ${values[field]}.`),
            { path: `quotation:${id}.${field}`, value: quotation[field as "totalPrice"], text: `${supplier.name} typed: ${documentFieldLabels[field]} ${quotation[field as "totalPrice"]}.` },
          ]),
        ])
      }

      const missing: DocumentField[] = [
        ...(values.totalPrice === null ? (["totalPrice"] as const) : []),
        // Without a delivery date ahead, nobody needs the lead time to decide.
        ...(daysLeft >= 0 && !leadTime(quotation) ? (["leadTimeDays"] as const) : []),
      ]
      // A missing validity date alone is not worth an email, but belongs in one that is sent anyway.
      if (missing.length > 0 && values.validUntil === null) missing.push("validUntil")
      if (missing.length > 0) {
        emit("document_incomplete", request.id, "quotation", id, `${source}:${missing.join(",")}`, quotation.submittedAt, [
          ...base,
          ...missing.map((field) => documentFact(field, `${confirmed ? "Missing in the confirmed document" : "Not found in the document (not confirmed yet)"}: ${documentFieldLabels[field]}.`)),
          ...(missing.includes("leadTimeDays") ? [deliveryFact] : []),
        ])
      }

      if (values.validUntil) {
        const left = calendarDaysUntil(values.validUntil, today)
        if (left >= 0 && left <= OFFER_EXPIRING_DAYS) {
          emit("offer_expiring", request.id, "quotation", id, `${source}:${values.validUntil}`, quotation.submittedAt, [...base, documentFact("validUntil", `${says}: valid until ${values.validUntil}.`)])
        }
      }
    }

    const latest = new Date(Math.max(...request.quotations.map((q) => q.submittedAt.getTime())))
    if (daysBetween(latest, today) <= QUOTATION_CUTOFF_DAYS) {
      // ── No offer can be awarded with the quotations received so far ──
      const firstOfSupplier = request.quotations.filter((q, i, all) => all.findIndex((o) => o.supplierId === q.supplierId) === i)
      const required = easiestOffer(offers)?.policy.tier?.quotesRequired ?? 0
      if (firstOfSupplier.length < required) {
        emit("quotes_missing", request.id, "request", request.id, `${firstOfSupplier.length}of${required}`, latest, [
          ...firstOfSupplier.map((q) => supplierFact("quotation", q)),
          receivedFact(request.quotations.find((q) => q.submittedAt.getTime() === latest.getTime())!),
        ])
      }

      // ── No offer can arrive in time. One unknown lead time is enough to doubt that ──
      const leads = recent.map(({ quotation }) => leadTime(quotation))
      if (leads.length > 0 && daysLeft >= 0 && leads.every((lead) => lead && lead.days > daysLeft)) {
        lateRequests.add(request.id)
        emit("delivery_at_risk", request.id, "request", request.id, `${deliveryDate}:${leads.length}`, latest, [
          deliveryFact,
          ...recent.flatMap(({ quotation }) => [supplierFact("quotation", quotation), leadTime(quotation)!.fact]),
        ])
      }
    }

    // ── A supplier is silent or their link expires: never both, and once per supplier ──
    const contacted = new Set(request.quotations.map((q) => q.supplierId))
    const newestFirst = [...request.messages].sort((a, b) => (b.sentAt?.getTime() ?? 0) - (a.sentAt?.getTime() ?? 0) || (a.id < b.id ? -1 : 1))
    for (const message of newestFirst) {
      const { id, sentAt, supplier, supplierId } = message
      if (!sentAt || !UNANSWERED_STATUSES.includes(message.status) || supplier.status === "BLACKLISTED" || contacted.has(supplierId)) continue
      contacted.add(supplierId)
      if (message.responseTokens.length === 0 || message.responseTokens.some((t) => t.usedAt)) continue

      const expiresAt = linkExpiry(message)
      const msLeft = expiresAt.getTime() - today.getTime()
      if (msLeft < -LINK_EXPIRED_CUTOFF_DAYS * DAY_MS) continue
      const silent = msLeft > LINK_EXPIRING_DAYS * DAY_MS
      if (silent && daysBetween(sentAt, today) < CHASE_AFTER_DAYS) continue
      emit(silent ? "supplier_silent" : "response_link_expiring", request.id, "message", id, expiresAt.toISOString(), sentAt, [
        supplierFact("message", message),
        sentFact({ ...message, sentAt }),
        {
          path: `message:${id}.responseTokens.${message.responseTokens.findIndex((t) => t.expiresAt.getTime() === expiresAt.getTime())}.expiresAt`,
          value: expiresAt.toISOString(),
          text: `The response link ${msLeft > 0 ? "works until" : "stopped working on"} ${isoDay(expiresAt)}.`,
        },
      ])
    }
  }

  // ── The same need was sent out twice ──
  const sent = open
    .map((request) => ({ request, first: firstSent(request) }))
    .filter((s): s is { request: OwnRequest; first: SnapshotMessage & { sentAt: Date } } => !!s.first && daysBetween(s.first.sentAt, today) <= DUPLICATE_WINDOW_DAYS)
    .sort((a, b) => a.first.sentAt.getTime() - b.first.sentAt.getTime() || (a.request.id < b.request.id ? -1 : 1))
  sent.forEach(({ request, first }, i) => {
    // A second RFQ is deliberate when the first one brings no offer in time.
    const earlier = sent.slice(0, i).find((s) => !lateRequests.has(s.request.id) && sameNeed(s.request, request))
    if (!earlier) return
    emit("duplicate_need", request.id, "request", request.id, earlier.request.id, first.sentAt, [
      titleFact(request),
      titleFact(earlier.request),
      ...[request, earlier.request].flatMap((r): Fact[] => {
        const { quantity, resourceType } = requestData(r)
        return [
          ...(resourceType ? [{ path: `request:${r.id}.structuredData.resourceType`, value: resourceType, text: `"${r.title}" asks for: ${resourceType}.` }] : []),
          ...(quantity ? [{ path: `request:${r.id}.structuredData.quantity`, value: quantity, text: `"${r.title}" asks for ${quantity} units.` }] : []),
        ]
      }),
      sentFact(first),
      { ...sentFact(earlier.first), text: `The earlier RFQ was sent on ${isoDay(earlier.first.sentAt)}.` },
    ])
  })

  return events
}
