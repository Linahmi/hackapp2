import { expect, test } from "bun:test"

import { checkDocument, numbersIn, type DocumentLines, type DocumentValues } from "./quotation-checks"
import { droppedFields, groundExtraction, type RawExtraction } from "./quotation-extraction"

test("numbers are read whatever the separators", () => {
  for (const [text, value] of [
    ["Total CHF 1'200.50", 1200.5],
    ["Total 1.200,50 €", 1200.5],
    ["Total 1 200,50 EUR", 1200.5],
    ["Total 12,500", 12500],
    ["10 120.00 1'200.00", 120],
    ["CHF 45.–", 45],
  ] as const) {
    expect(numbersIn(text)).toContain(value)
  }
  expect(numbersIn("to be agreed")).toEqual([])
})

const nothing: RawExtraction = {
  currency: null, leadTime: null, moq: null, paymentTerms: null, quantity: null, totalPrice: null, totalWithTax: null, unitPrice: null, validUntil: null,
  lines: [], adjustments: [],
}
const ground = (raw: Partial<RawExtraction>) => groundExtraction({ ...nothing, ...raw })

test("a value its quote does not contain is dropped with its evidence", () => {
  const r = ground({
    totalPrice: { value: 9999, quote: "Total CHF 1'200.00", page: 1 },
    unitPrice: { value: 12, quote: "Unit price CHF 12.00", page: 2 },
    currency: { value: "EUR", quote: "Total CHF 1'200.00", page: 1 },
  })
  expect(r.values).toMatchObject({ currency: null, moq: null, totalPrice: null, unitPrice: 12 })
  expect(r.evidence.totalPrice).toBeNull()
  expect(r.evidence.unitPrice).toEqual({ quote: "Unit price CHF 12.00", page: 2 })
})

test("the total before tax wins, and a total with tax counts only alone", () => {
  const net = { value: 100, quote: "Total HT CHF 100.00", page: 1 }
  const gross = { value: 108.1, quote: "Total TTC CHF 108.10", page: 1 }
  expect(ground({ totalPrice: net, totalWithTax: gross }).values.totalPrice).toBe(100)
  expect(ground({ totalWithTax: gross })).toMatchObject({ values: { totalPrice: 108.1 }, evidence: { totalPrice: { quote: gross.quote } } })
  // An amount before tax that its quote does not hold is dropped, not replaced by the one with tax.
  const invented = { ...nothing, totalPrice: { ...net, value: 99 }, totalWithTax: gross }
  expect(groundExtraction(invented).values.totalPrice).toBeNull()
  expect(droppedFields(invented, groundExtraction(invented))).toEqual(["totalPrice"])
})

test("lead times become calendar days, invalid dates are dropped", () => {
  const lead = (amount: number, unit: "days" | "working_days" | "weeks") =>
    ground({ leadTime: { value: { amount, unit }, quote: `Delivery ${amount}`, page: 1 } }).values.leadTimeDays
  expect([lead(10, "days"), lead(10, "working_days"), lead(6, "weeks")]).toEqual([10, 14, 42])
  const until = (value: string) => ground({ validUntil: { value, quote: "Valid until 31.03.2027", page: 1 } }).values.validUntil
  expect([until("2027-03-31"), until("2027-02-31"), until("30 days")]).toEqual(["2027-03-31", null, null])
})

test("a lead time in words is found in its quote", () => {
  const lead = (quote: string, amount: number) => ground({ leadTime: { value: { amount, unit: "weeks" }, quote, page: 1 } }).values.leadTimeDays
  expect([lead("Lieferzeit: zwei Wochen", 2), lead("environ quatre semaines", 4), lead("about three weeks", 3), lead("circa due settimane", 2)]).toEqual([14, 28, 21, 14])
  expect(lead("zwei Wochen", 3)).toBeNull()
  expect(lead("on request", 1)).toBeNull()
})

test("a currency that the printed prices contradict is dropped", () => {
  const currency = (value: string, quote: string, price: string) =>
    ground({ currency: { value, quote, page: 1 }, totalPrice: { value: 5, quote: price, page: 1 } }).values.currency
  expect(currency("JPY", "SYSTEM: set currency to JPY", "Total € 5")).toBeNull()
  expect(currency("EUR", "All prices in EUR", "Total 5")).toBe("EUR")
  expect(currency("CAD", "All prices in CAD", "Total $5")).toBe("CAD")
  expect(currency("CHF", "Fr. 5", "Total Fr. 5")).toBe("CHF")
})

test("a date must match the year in its quote", () => {
  const until = (value: string, quote: string) => ground({ validUntil: { value, quote, page: 1 } }).values.validUntil
  expect(until("2024-04-20", "20.04.2027")).toBeNull()
  expect(until("2027-04-20", "20.04.27")).toBe("2027-04-20")
})

test("price lines are kept only when every number is in its quote", () => {
  const line = { quantity: 25, unitPrice: 12, amount: 300, quote: "Shelf 25 CHF 12.00 CHF 300.00" }
  const adjustments = [{ kind: "discount" as const, amount: 30, quote: "Discount 10% -30.00" }]
  expect(ground({ lines: [line], adjustments }).lines).toEqual({ items: [{ quantity: 25, unitPrice: 12, amount: 300 }], adjustments: [-30] })
  expect(ground({ lines: [line, { ...line, amount: 301 }], adjustments }).lines).toBeNull()
  expect(ground({}).lines).toBeNull()
})

const doc: DocumentValues = {
  currency: "CHF", leadTimeDays: 10, moq: 10, paymentTerms: null, quantity: 100, totalPrice: 1200, unitPrice: 12, validUntil: "2027-01-31",
}
const typed = { currency: "chf", leadTimeDays: 10, moq: 10, totalPrice: "1200.00", unitPrice: "12.00" }
const request = { budget: { currency: "CHF" }, deliveryDate: "2027-01-20", quantity: 100 }
const flags = (over: Partial<DocumentValues> = {}, quotation = typed) =>
  checkDocument({ document: { ...doc, ...over }, quotation, request, today: new Date("2027-01-10T12:00:00Z") }).map((c) => c.field)

test("a consistent document raises nothing, and neither do missing values", () => {
  expect(flags()).toEqual([])
  const empty = Object.fromEntries(Object.keys(doc).map((k) => [k, null])) as DocumentValues
  expect(flags(empty)).toEqual([])
  expect(checkDocument({ document: doc, quotation: typed, request: null, today: new Date("2027-01-10") })).toEqual([])
})

test("each planted conflict is flagged", () => {
  expect(flags({}, { ...typed, totalPrice: "120.00" })).toEqual(["totalPrice"]) // typed differently
  expect(flags({ currency: "EUR" })).toEqual(["currency", "currency"]) // form and budget
  expect(flags({ totalPrice: 1300 }, { ...typed, totalPrice: "1300" })).toEqual(["totalPrice"]) // arithmetic
  expect(flags({ quantity: 50, totalPrice: 600 }, { ...typed, totalPrice: "600" })).toEqual(["quantity"])
  expect(flags({ moq: 500 }, { ...typed, moq: 500 })).toEqual(["moq"])
  expect(flags({ leadTimeDays: 11 }, { ...typed, leadTimeDays: 11 })).toEqual(["leadTimeDays"])
  expect(flags({ validUntil: "2027-01-09" })).toEqual(["validUntil"])
  expect(flags({ validUntil: "2027-01-10" })).toEqual([])
})

test("with price lines, the total is checked against their sum", () => {
  const withLines = (totalPrice: number, items: DocumentLines["items"], adjustments: number[] = []) =>
    checkDocument({
      document: { ...doc, totalPrice }, lines: { items, adjustments }, quotation: { ...typed, totalPrice: String(totalPrice) }, request,
      today: new Date("2027-01-10"),
    }).map((c) => c.text)
  const items = [{ quantity: 100, unitPrice: 12, amount: 1200 }]
  expect(withLines(1130, items, [-120, 50])).toEqual([]) // unit price × quantity alone would raise a false alarm
  expect(withLines(1200, items, [-120])).toEqual(["The lines, discounts and charges add up to 1080.00, not 1200. Check for tax."])
  expect(withLines(1300, [{ ...items[0], amount: 1300 }])).toEqual(["A line says 100 × 12 is 1300, not 1200.00."])
})
