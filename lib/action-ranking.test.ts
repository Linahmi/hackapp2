import { expect, test } from "bun:test"
import {
  CHASE_AFTER_DAYS,
  LINK_EXPIRED_CUTOFF_DAYS,
  LINK_EXPIRING_DAYS,
  QUOTATION_CUTOFF_DAYS,
  rankActions,
  WEIGHTS,
  type ActionSnapshot,
} from "./action-ranking"

type Request = ActionSnapshot["requests"][number]
type Message = Request["messages"][number]
type Quotation = Request["quotations"][number]
type Approval = ActionSnapshot["approvals"][number]

const today = new Date("2026-12-29T09:00:00Z")
const at = (days: number) => new Date(today.getTime() + days * 86_400_000)
const values = { currency: "CHF", leadTimeDays: null, moq: null, paymentTerms: null, quantity: null, totalPrice: 1000, unitPrice: 10, validUntil: null }
const noDocument = { attached: false, extracted: null, reviewed: null }
const supplier = (name: string) => ({ name, status: "ACTIVE" as const })

const message = (over: Partial<Message> = {}): Message => ({
  id: "m1", responseTokens: [{ expiresAt: at(20), usedAt: null }], sentAt: at(-10), status: "SENT",
  subject: "RFQ: desks", supplier: supplier("Acme"), supplierEmail: "sales@acme.test", supplierId: "acme", ...over,
})
const quotation = (over: Partial<Quotation> = {}): Quotation => ({
  id: "q1", currency: "CHF", document: noDocument, leadTimeDays: null, moq: null, submittedAt: at(-3),
  supplier: supplier("Borel"), supplierId: "borel", totalPrice: "1000.00", unitPrice: "10.00", ...over,
})
const request = (over: Partial<Request> = {}): Request => ({
  id: "r1", hasActiveSelection: false, messages: [], quotations: [], status: "RFQ_SENT", structuredData: null, title: "Desks", ...over,
})
const approval = (over: Partial<Approval> = {}): Approval => ({
  id: "a1", createdAt: at(-2), quotation: quotation(), request: { id: "r9", status: "SUPPLIER_SELECTED", structuredData: null, title: "Laptops" }, ...over,
})
const rank = (requests: Request[], approvals: Approval[] = [], now = today) => rankActions({ approvals, requests }, now)
const kinds = (...args: Parameters<typeof rank>) => rank(...args).map((a) => a.kind)
const forMessage = (over: Partial<Message>) => kinds([request({ messages: [message(over)] })])
const forQuotation = (over: Partial<Quotation>) => rank([request({ quotations: [quotation(over)] })])

test("a silent supplier is chased from the threshold on, in every sent status", () => {
  expect(forMessage({ sentAt: at(-CHASE_AFTER_DAYS) })).toEqual(["chase_rfq"])
  expect(forMessage({ sentAt: at(-CHASE_AFTER_DAYS + 0.01) })).toEqual([])
  for (const status of ["QUEUED", "SENT", "DELIVERED", "OPENED"] as const) expect(forMessage({ status })).toEqual(["chase_rfq"])
  for (const status of ["PENDING", "REPLIED", "BOUNCED", "FAILED"] as const) expect(forMessage({ status })).toEqual([])
  expect(forMessage({ sentAt: null })).toEqual([])
  expect(forMessage({ supplier: { name: "Acme", status: "BLACKLISTED" } })).toEqual([])
})

test("an expiring or just expired link is extended instead, until the RFQ is dead", () => {
  const link = (days: number) => forMessage({ sentAt: at(-28), responseTokens: [{ expiresAt: at(days), usedAt: null }] })
  expect(link(LINK_EXPIRING_DAYS + 0.01)).toEqual(["chase_rfq"])
  expect(link(LINK_EXPIRING_DAYS)).toEqual(["extend_link"])
  expect(link(0)).toEqual(["extend_link"])
  expect(link(-LINK_EXPIRED_CUTOFF_DAYS)).toEqual(["extend_link"])
  expect(link(-LINK_EXPIRED_CUTOFF_DAYS - 0.01)).toEqual([])
  expect(forMessage({ responseTokens: [{ expiresAt: at(1), usedAt: at(-1) }] })).toEqual([])
  expect(forMessage({ responseTokens: [] })).toEqual([])
})

test("a supplier appears once, and not at all after quoting", () => {
  const twice = [message({ id: "old", sentAt: at(-20) }), message({ id: "new", sentAt: at(-6) })]
  expect(rank([request({ messages: twice })]).map((a) => a.key.split(":")[1])).toEqual(["new"])
  expect(kinds([request({ messages: twice, quotations: [quotation({ supplierId: "acme" })] })])).toEqual([])
})

test("the reminder is a mailto link that cannot be broken by its content", () => {
  const [{ href }] = rank([request({ title: "A & B?", messages: [message({ supplierEmail: "x&cc=evil@acme.test" })] })])
  const url = new URL(href!)
  expect(url.protocol).toBe("mailto:")
  expect(decodeURIComponent(url.pathname)).toBe("x&cc=evil@acme.test")
  expect([...url.searchParams.keys()]).toEqual(["subject", "body"])
  expect(url.searchParams.get("body")).toContain(`"A & B?"`)
})

test("a document asks for review until it is confirmed and agrees with the typed figures", () => {
  const review = (document: Quotation["document"], over = {}) => forQuotation({ document, ...over })
  expect(review(noDocument)).toEqual([])
  expect(review({ attached: true, extracted: null, reviewed: null })[0].key).toBe("review_quotation:q1:unread")
  expect(review({ attached: true, extracted: values, reviewed: null })[0].key).toBe("review_quotation:q1:unconfirmed")
  expect(review({ attached: true, extracted: values, reviewed: values })).toEqual([])
  const [conflict] = review({ attached: true, extracted: values, reviewed: { ...values, totalPrice: 1200 } })
  expect(conflict.key).toBe("review_quotation:q1:conflict:totalPrice=1200")
  expect(conflict.reason).toContain("Total price")
  // Before confirming too, a document that disagrees comes before one that agrees or was not read.
  const blocking = (extracted: typeof values | null) => review({ attached: true, extracted, reviewed: null })[0].factors.find((f) => f.name === "blocking")!.points
  expect(blocking({ ...values, totalPrice: 1200 })).toBeGreaterThan(blocking(values))
  expect(blocking(null)).toBe(blocking(values))
  // An expired offer or a sum that includes tax is not a disagreement with the typed figures.
  expect(review({ attached: true, extracted: values, reviewed: { ...values, quantity: 90, validUntil: "2026-01-01" } })).toEqual([])
  const unread = { attached: true, extracted: null, reviewed: null }
  expect(review(unread, { submittedAt: at(-QUOTATION_CUTOFF_DAYS) })).toHaveLength(1)
  expect(review(unread, { submittedAt: at(-QUOTATION_CUTOFF_DAYS - 1) })).toHaveLength(0)
})

test("more quotations are needed only while no offer meets its tier", () => {
  const offers = (...list: [string, string][]) => kinds([request({ quotations: list.map(([supplierId, totalPrice], i) => quotation({ id: `q${i}`, supplierId, totalPrice })) })])
  expect(offers(["a", "24999.99"])).toEqual([])
  expect(offers(["a", "25000"])).toEqual(["collect_quotation"])
  expect(offers(["a", "25000"], ["a", "26000"])).toEqual(["collect_quotation"])
  expect(offers(["a", "25000"], ["b", "26000"])).toEqual([])
  expect(offers(["a", "200000"], ["b", "250000"])).toEqual(["collect_quotation"])
  expect(offers(["a", "200000"], ["b", "20000"])).toEqual([])
  expect(offers()).toEqual([])
  expect(forQuotation({ currency: "JPY", totalPrice: "90000000" })).toEqual([])
  expect(forQuotation({ totalPrice: "25000", submittedAt: at(-QUOTATION_CUTOFF_DAYS - 1) })).toEqual([])
})

test("finished requests and requests with a selection ask for nothing", () => {
  const open = { messages: [message()], quotations: [quotation({ totalPrice: "30000", document: { attached: true, extracted: null, reviewed: null } })] }
  expect(kinds([request(open)]).sort()).toEqual(["chase_rfq", "collect_quotation", "review_quotation"])
  expect(kinds([request({ ...open, hasActiveSelection: true })])).toEqual([])
  for (const status of ["APPROVED", "COMPLETED", "CANCELLED"] as const) expect(kinds([request({ ...open, status })])).toEqual([])
  expect(kinds([], [approval()])).toEqual(["decide_approval"])
  expect(kinds([], [approval({ request: { ...approval().request, status: "CANCELLED" } })])).toEqual([])
})

test("every score is explained by its factors", () => {
  const actions = rank(
    [request({ messages: [message()], quotations: [quotation({ totalPrice: "30000" })], structuredData: { budget: { amount: 300, currency: "CHF", type: "per_unit" }, quantity: 200 } })],
    [approval({ quotation: quotation({ currency: "JPY" }) })],
  )
  expect(actions).toHaveLength(3)
  for (const action of actions) {
    expect(action.factors.map((f) => f.name)).toEqual(["money", "urgency", "blocking"])
    expect(action.score).toBe(action.factors.reduce((sum, f) => sum + f.points, 0))
    for (const f of action.factors) {
      expect(f.points).toBeGreaterThanOrEqual(0)
      expect(f.points).toBeLessThanOrEqual(f.max)
      expect(f.text).toEndWith(".")
    }
  }
  const money = (kind: string) => actions.find((a) => a.kind === kind)!.factors[0]
  expect(money("chase_rfq").text).toBe("The budget, CHF 60,000, is in approval tier 2 of 5.")
  expect(money("decide_approval").text).toContain("no approval tier exists")
  expect(WEIGHTS.money + WEIGHTS.urgency + WEIGHTS.blocking).toBe(100)
})

test("a close delivery date raises the urgency; an unreadable one is ignored", () => {
  const urgency = (deliveryDate?: string) => rank([request({ messages: [message()], structuredData: { deliveryDate } })])[0].factors[1]
  expect(urgency("2027-01-01").points).toBeGreaterThan(urgency().points)
  expect(urgency("2027-01-01").text).toBe("Delivery is requested in 3 days.")
  expect(urgency("2026-12-20").points).toBe(WEIGHTS.urgency)
  expect(urgency("soon")).toEqual(urgency())
})

test("the order does not depend on the input order, and ties are stable", () => {
  const messages = ["c", "a", "b"].map((id) => message({ id, supplierId: id }))
  const requests = [request({ messages }), request({ id: "r2", title: "Lamps", messages: [message({ id: "d", sentAt: at(-12) })] })]
  const expected = rank(requests)
  expect(expected.map((a) => a.key.split(":")[1])).toEqual(["d", "a", "b", "c"])
  expect(rank([...requests].reverse().map((r) => ({ ...r, messages: [...r.messages].reverse() })))).toEqual(expected)
  expect(new Set(expected.map((a) => a.key)).size).toBe(expected.length)
})

test("a key survives a new day and changes with the situation", () => {
  const key = (over: Partial<Message>, now = today) => rank([request({ messages: [message(over)] })], [], now)[0].key
  expect(key({}, at(1))).toBe(key({}))
  expect(key({ status: "OPENED" })).toBe(key({}))
  expect(key({ responseTokens: [{ expiresAt: at(30), usedAt: null }] })).not.toBe(key({}))
  // The same message close to its deadline is a new problem.
  expect(key({}, at(18))).not.toBe(key({}))
  const collect = (...ids: string[]) => rank([request({ quotations: ids.map((id) => quotation({ id, supplierId: id, totalPrice: "200000" })) })])[0].key
  expect(collect("a")).not.toBe(collect("a", "b"))
})
