import { expect, test } from "bun:test"

import { checkDocument, numbersIn, type DocumentValues } from "./quotation-checks"
import { groundExtraction, type RawExtraction } from "./quotation-extraction"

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
  currency: null, leadTime: null, moq: null, paymentTerms: null, quantity: null, totalPrice: null, unitPrice: null, validUntil: null,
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

test("lead times become calendar days, invalid dates are dropped", () => {
  const lead = (amount: number, unit: "days" | "working_days" | "weeks") =>
    ground({ leadTime: { value: { amount, unit }, quote: `Delivery ${amount}`, page: 1 } }).values.leadTimeDays
  expect([lead(10, "days"), lead(10, "working_days"), lead(6, "weeks")]).toEqual([10, 14, 42])
  const until = (value: string) => ground({ validUntil: { value, quote: "Valid until 31.03.2027", page: 1 } }).values.validUntil
  expect([until("2027-03-31"), until("2027-02-31"), until("30 days")]).toEqual(["2027-03-31", null, null])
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
