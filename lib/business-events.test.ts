import { expect, test } from "bun:test"
import { rankActions } from "./action-ranking"
import { checkExplanation, corruptedCopies } from "./action-ranking-faithfulness"
import {
  CHASE_AFTER_DAYS,
  detectEvents,
  DUPLICATE_WINDOW_DAYS,
  LINK_EXPIRING_DAYS,
  OFFER_EXPIRING_DAYS,
  QUOTATION_CUTOFF_DAYS,
  snapshotValue,
  type ActionSnapshot,
  type BusinessEventKind,
  type OwnRequest,
  type SnapshotMessage,
  type SnapshotQuotation,
} from "./business-events"
import type { DocumentValues } from "./quotation-checks"

const today = new Date("2026-12-29T09:00:00Z")
const at = (days: number) => new Date(today.getTime() + days * 86_400_000)
const day = (days: number) => at(days).toISOString().slice(0, 10)
const active = (name: string) => ({ name, status: "ACTIVE" as const })
const values = (over: Partial<DocumentValues> = {}): DocumentValues => ({
  currency: "CHF", leadTimeDays: null, moq: null, paymentTerms: null, quantity: null, totalPrice: 1000, unitPrice: 10, validUntil: null, ...over,
})
const none = { attached: false, extracted: null, reviewed: null }
const read = (over: Partial<DocumentValues> = {}) => ({ attached: true, extracted: values(over), reviewed: null })
const confirmed = (over: Partial<DocumentValues> = {}) => ({ attached: true, extracted: values(over), reviewed: values(over) })

const message = (over: Partial<SnapshotMessage> = {}): SnapshotMessage => ({
  id: "m1", responseTokens: [{ expiresAt: at(20), usedAt: null }], sentAt: at(-10), status: "SENT",
  subject: "RFQ: desks", supplier: active("Acme"), supplierEmail: "sales@acme.test", supplierId: "acme", ...over,
})
const quotation = (over: Partial<SnapshotQuotation> = {}): SnapshotQuotation => ({
  id: "q1", currency: "CHF", document: none, leadTimeDays: null, moq: null, submittedAt: at(-3),
  supplier: active("Borel"), supplierId: "borel", totalPrice: "1000.00", unitPrice: "10.00", ...over,
})
const request = (over: Partial<OwnRequest> = {}): OwnRequest => ({
  id: "r1", hasActiveSelection: false, messages: [], quotations: [], status: "RFQ_SENT", structuredData: null, title: "Desks", ...over,
})
const approvalOf = (over = {}): ActionSnapshot["approvals"][number] => ({
  id: "a1", createdAt: at(-2), quotation: quotation({ id: "q9" }), request: { id: "r9", status: "SUPPLIER_SELECTED", structuredData: null, title: "Laptops" }, ...over,
})
const own = (...requests: Partial<OwnRequest>[]): ActionSnapshot => ({ approvals: [], requests: requests.map((r) => request(r)) })
const find = (kind: BusinessEventKind, snapshot: ActionSnapshot, now = today) => detectEvents(snapshot, now).filter((e) => e.kind === kind)
const has = (kind: BusinessEventKind, snapshot: ActionSnapshot) => find(kind, snapshot).length > 0
const actionKinds = (snapshot: ActionSnapshot) => rankActions(snapshot, today).map((a) => a.kind)

test("approval_waiting: until the request is finished", () => {
  const event = find("approval_waiting", { approvals: [approvalOf()], requests: [] })[0]
  expect(event).toMatchObject({ key: "approval_waiting:a1", requestId: "r9", subject: { type: "approval", id: "a1" }, occurredAt: at(-2) })
  expect(has("approval_waiting", { approvals: [approvalOf({ request: { ...approvalOf().request, status: "COMPLETED" } })], requests: [] })).toBe(false)
})

test("quotation_received: recent, not blacklisted, and an action only when there is something to check", () => {
  const received = (over: Partial<SnapshotQuotation>) => has("quotation_received", own({ quotations: [quotation(over)] }))
  expect(received({})).toBe(true)
  expect(received({ submittedAt: at(-QUOTATION_CUTOFF_DAYS) })).toBe(true)
  expect(received({ submittedAt: at(-QUOTATION_CUTOFF_DAYS - 1) })).toBe(false)
  expect(received({ supplier: { name: "Borel", status: "BLACKLISTED" } })).toBe(false)
  expect(actionKinds(own({ quotations: [quotation()] }))).toEqual([])
})

test("document_conflict: confirmed values, and unconfirmed ones that are described as such", () => {
  const conflict = (document: SnapshotQuotation["document"]) => own({ quotations: [quotation({ document })] })
  expect(has("document_conflict", conflict(confirmed()))).toBe(false)
  expect(has("document_conflict", conflict(confirmed({ totalPrice: 1000.005 })))).toBe(false)
  expect(has("document_conflict", conflict({ ...confirmed({ totalPrice: 1200 }), attached: false }))).toBe(false)

  const [event] = find("document_conflict", conflict(confirmed({ totalPrice: 1200 })))
  expect(event.facts).toContainEqual({ path: "quotation:q1.document.reviewed.totalPrice", value: 1200, text: "The confirmed document says: Total price 1200." })
  expect(event.facts).toContainEqual({ path: "quotation:q1.totalPrice", value: "1000.00", text: "Borel typed: Total price 1000.00." })

  const unconfirmed = conflict(read({ totalPrice: 1200 }))
  expect(find("document_conflict", unconfirmed)[0].facts[2].text).toContain("not confirmed yet")
  const actions = rankActions(unconfirmed, today)
  // One action per document, with the key it had before the conflict was described.
  expect(actions.map((a) => a.key)).toEqual(["review_quotation:q1:unconfirmed"])
  expect(actions[0].event).toBe("document_conflict")
  expect(actions[0].reason).toContain("not confirmed yet")
  expect(actions[0].factors[0].text).toContain("not confirmed yet, CHF 1,200,")
})

test("document_incomplete: a missing total, or a missing lead time when a date is requested", () => {
  const offer = (document: SnapshotQuotation["document"], deliveryDate?: string, over: Partial<SnapshotQuotation> = {}) =>
    own({ messages: [message({ supplierId: "borel", status: "REPLIED" })], quotations: [quotation({ document, ...over })], structuredData: { deliveryDate } })
  expect(has("document_incomplete", offer(confirmed()))).toBe(false)
  expect(has("document_incomplete", offer(confirmed(), "soon"))).toBe(false)
  expect(has("document_incomplete", offer(confirmed({ leadTimeDays: 5 }), day(60)))).toBe(false)
  expect(has("document_incomplete", offer(confirmed(), day(60), { leadTimeDays: 5 }))).toBe(false)
  expect(has("document_incomplete", offer(none, day(60)))).toBe(false)
  expect(find("document_incomplete", offer(confirmed({ totalPrice: null })))[0].key).toBe("document_incomplete:q1:reviewed:totalPrice,validUntil")
  // Confirming the document comes before asking the supplier about it.
  expect(actionKinds(offer(read({ totalPrice: null })))).toEqual(["review_quotation"])

  const [action] = rankActions(offer(confirmed(), day(60)), today)
  expect(action).toMatchObject({ kind: "ask_supplier", event: "document_incomplete", reason: "The confirmed document from Borel does not state: Lead time (days), Valid until." })
  const mail = new URL(action.href!)
  expect(mail.pathname).toBe("sales@acme.test")
  expect(mail.searchParams.get("body")).toContain("How many days after the order can you deliver?")
})

test("offer_expiring: from a week before until the last valid day", () => {
  const offer = (days: number, document = confirmed) => own({ quotations: [quotation({ document: document({ validUntil: day(days) }) })] })
  expect(has("offer_expiring", offer(OFFER_EXPIRING_DAYS))).toBe(true)
  expect(has("offer_expiring", offer(OFFER_EXPIRING_DAYS + 1))).toBe(false)
  expect(has("offer_expiring", offer(0))).toBe(true)
  expect(has("offer_expiring", offer(-1))).toBe(false)
  expect(rankActions(offer(0), today)[0]).toMatchObject({ kind: "decide_offer", reason: "The offer from Borel expires today, on 2026-12-29." })
  // The time of day does not matter: the offer is valid until the end of its last day.
  expect(find("offer_expiring", offer(0), new Date("2026-12-29T23:59:00Z"))).toHaveLength(1)

  // An unconfirmed date raises the urgency of the check, and does not ask for a decision.
  const [review, ...rest] = rankActions(offer(1, read), today)
  expect(rest).toEqual([])
  expect(review.kind).toBe("review_quotation")
  expect(review.factors[1].text).toBe("The document seems to say that the offer expires in 1 day. Nobody has confirmed that yet.")
  expect(review.score).toBeGreaterThan(rankActions(offer(30, read), today)[0].score)
})

test("delivery_at_risk: only when every offer is known to be late", () => {
  const offers = (deliveryDate: string | undefined, ...leads: (number | null)[]) =>
    own({ quotations: leads.map((leadTimeDays, i) => quotation({ id: `q${i}`, supplierId: `s${i}`, supplier: active(`S${i}`), leadTimeDays })), structuredData: { deliveryDate } })
  expect(has("delivery_at_risk", offers(day(10), 11, 30))).toBe(true)
  expect(has("delivery_at_risk", offers(day(10), 10, 30))).toBe(false)
  expect(has("delivery_at_risk", offers(day(10), 11, null))).toBe(false)
  expect(has("delivery_at_risk", offers(day(10)))).toBe(false)
  expect(has("delivery_at_risk", offers(day(-1), 11))).toBe(false)
  expect(has("delivery_at_risk", offers("soon", 11))).toBe(false)
  expect(has("delivery_at_risk", offers(undefined, 11))).toBe(false)
  expect(rankActions(offers(day(10), 30, 14), today)[0]).toMatchObject({
    kind: "find_alternatives",
    reason: "Ordered today, the fastest offer, from S1, arrives 4 days after the requested date, 2027-01-08.",
  })
  // A confirmed lead time beats the typed one.
  const corrected = own({ quotations: [quotation({ leadTimeDays: 5, document: confirmed({ leadTimeDays: 40 }) })], structuredData: { deliveryDate: day(10) } })
  expect(find("delivery_at_risk", corrected)[0].facts).toContainEqual({ path: "quotation:q1.document.reviewed.leadTimeDays", value: 40, text: "Lead time of Borel: 40 days." })
})

test("supplier_silent and response_link_expiring: one or the other", () => {
  const kindsFor = (over: Partial<SnapshotMessage>) => detectEvents(own({ messages: [message(over)] }), today).map((e) => e.kind)
  expect(kindsFor({ sentAt: at(-CHASE_AFTER_DAYS) })).toEqual(["supplier_silent"])
  expect(kindsFor({ sentAt: at(-CHASE_AFTER_DAYS + 0.01) })).toEqual([])
  expect(kindsFor({ status: "REPLIED" })).toEqual([])
  expect(kindsFor({ responseTokens: [{ expiresAt: at(LINK_EXPIRING_DAYS), usedAt: null }] })).toEqual(["response_link_expiring"])
  // The fact names the token that lasts longest.
  const tokens = [{ expiresAt: at(1), usedAt: null }, { expiresAt: at(3), usedAt: null }]
  expect(find("response_link_expiring", own({ messages: [message({ responseTokens: tokens })] }))[0].facts[2].path).toBe("message:m1.responseTokens.1.expiresAt")
})

test("quotes_missing: suppliers count once", () => {
  const offers = (...ids: string[]) => own({ quotations: ids.map((supplierId, i) => quotation({ id: `q${i}`, supplierId, totalPrice: "30000" })) })
  expect(find("quotes_missing", offers("a", "a"))[0].key).toBe("quotes_missing:r1:1of2")
  expect(has("quotes_missing", offers("a", "b"))).toBe(false)
})

test("duplicate_need: two open requests for the same thing within a month", () => {
  const pair = (a: object, b: object, over: Partial<OwnRequest> = {}, sent = -4) =>
    own(
      { id: "r1", title: "First", structuredData: a, messages: [message({ id: "m1", status: "REPLIED", sentAt: at(-10) })] },
      { id: "r2", title: "Second", structuredData: b, messages: [message({ id: "m2", status: "REPLIED", sentAt: at(sent) })], ...over },
    )
  const same = (a: string, b: string, more = {}) => has("duplicate_need", pair({ resourceType: a }, { resourceType: b, ...more }))
  expect(same("chairs", "chair")).toBe(true)
  expect(same("Chairs", "office chairs")).toBe(true)
  expect(same("boxes", "box")).toBe(true)
  expect(same("batteries", "battery")).toBe(true)
  expect(same("écrans", "ecran")).toBe(true)
  expect(same("laptops", "laptop bags")).toBe(false)
  expect(same("chairs", "desks")).toBe(false)
  expect(same("chairs", "ergonomic mesh office chairs")).toBe(false)
  expect(same("iphone 15", "iphone 16")).toBe(false)
  expect(same("?", "!")).toBe(false)

  const chairs = { resourceType: "chairs" }
  expect(has("duplicate_need", pair({ ...chairs, locationCountry: "France" }, { ...chairs, locationCountry: "Spain" }))).toBe(false)
  expect(has("duplicate_need", pair({ ...chairs, locationCountry: "France" }, chairs))).toBe(true)
  expect(has("duplicate_need", pair(chairs, chairs, { status: "CANCELLED" }))).toBe(false)
  expect(has("duplicate_need", pair(chairs, chairs, { hasActiveSelection: true }))).toBe(false)
  expect(has("duplicate_need", pair(chairs, chairs, { messages: [] }))).toBe(false)
  expect(has("duplicate_need", pair(chairs, chairs, {}, -DUPLICATE_WINDOW_DAYS - 1))).toBe(false)
  // Without a resource type, only identical titles count.
  expect(has("duplicate_need", pair({}, {}))).toBe(false)
  expect(has("duplicate_need", pair({}, {}, { title: "first" }))).toBe(true)

  // The later request asks for the decision, whatever the input order.
  const snapshot = pair(chairs, chairs)
  for (const requests of [snapshot.requests, [...snapshot.requests].reverse()]) {
    expect(rankActions({ approvals: [], requests }, today).map((a) => [a.key, a.href])).toEqual([["compare_requests:r2:r1", "/requests/r1/compare"]])
  }
  // A second RFQ is deliberate when the first one brings no offer in time.
  snapshot.requests[0] = { ...snapshot.requests[0], quotations: [quotation({ leadTimeDays: 50 })], structuredData: { ...chairs, deliveryDate: day(10) } }
  expect(has("duplicate_need", snapshot)).toBe(false)
})

// Every kind of event and action, at an odd time of day.
const everything: ActionSnapshot = {
  approvals: [approvalOf(), approvalOf({ id: "a2", quotation: quotation({ id: "q8", currency: "JPY", supplier: active("Ōta Works 3") }), request: { ...approvalOf().request, id: "r8", structuredData: { deliveryDate: day(12) } } })],
  requests: [
    request({
      messages: [message(), message({ id: "m2", supplierId: "s2", supplier: active("acme labs"), sentAt: at(-28), responseTokens: [{ expiresAt: at(2), usedAt: null }] })],
      structuredData: { budget: { amount: 300, currency: "chf", type: "per_unit" }, quantity: 200, resourceType: "desk" },
      quotations: [quotation({ totalPrice: "30000.50", document: read({ totalPrice: 31000, validUntil: day(3) }) })],
    }),
    request({ id: "r2", title: "Desks for 2027", structuredData: { resourceType: "desks", deliveryDate: day(9) }, messages: [message({ id: "m3", status: "REPLIED", sentAt: at(-2), supplierId: "borel" })], quotations: [quotation({ id: "q2", leadTimeDays: null, document: confirmed({ totalPrice: null, validUntil: day(5) }) })] }),
    request({ id: "r3", title: "Lamps", structuredData: { deliveryDate: day(9) }, quotations: [quotation({ id: "q3", leadTimeDays: 40, document: confirmed({ totalPrice: 1200, leadTimeDays: 45 }) })] }),
  ],
}

test("every fact is in the snapshot, and every explanation follows from it, on any day", () => {
  const kinds = new Set<string>()
  const actions = new Set<string>()
  for (let hours = 0; hours < 40 * 24; hours += 37) {
    const now = new Date(today.getTime() + hours * 3_600_000)
    for (const event of detectEvents(everything, now)) {
      kinds.add(event.kind)
      expect(event.facts.length).toBeGreaterThan(0)
      for (const fact of event.facts) expect(snapshotValue(everything, fact.path)).toEqual(fact.value)
    }
    for (const action of rankActions(everything, now)) {
      actions.add(action.kind)
      expect(checkExplanation(action, everything, now).problems).toEqual([])
    }
  }
  expect(kinds.size).toBe(10)
  expect(actions.size).toBe(9)
})

test("the explanation check catches wrong numbers, names, dates, points and facts", () => {
  const ranked = rankActions(everything, today)
  const problems = (action: (typeof ranked)[number]) => checkExplanation(action, everything, today).problems
  const copies = ranked.flatMap(corruptedCopies)
  expect(copies.length).toBeGreaterThan(50)
  for (const copy of copies) expect(problems(copy)).not.toEqual([])

  const [action] = ranked
  const [money, urgency, blocking] = action.factors
  expect(problems(action)).toEqual([])
  expect(problems({ ...action, score: action.score + 1 })).not.toEqual([])
  // Shifting points between factors keeps the sum, but not the explanation.
  expect(problems({ ...action, factors: [{ ...money, points: money.points - 1 }, { ...urgency, points: urgency.points + 1 }, blocking] })).not.toEqual([])
  expect(problems({ ...action, facts: action.facts.map((f) => ({ ...f, value: "invented" })) })).not.toEqual([])
  expect(problems({ ...action, reason: `${action.reason} Contoso offers CHF 5 less.` })).toHaveLength(2)
  // An unconfirmed amount presented as if it were confirmed.
  const unconfirmed = ranked.find((a) => a.key === "review_quotation:q1:unconfirmed")!
  const [amount, ...others] = unconfirmed.factors
  expect(problems({ ...unconfirmed, factors: [{ ...amount, text: "The amount, CHF 31,000, is in approval tier 2 of 5." }, ...others] })).not.toEqual([])
})
