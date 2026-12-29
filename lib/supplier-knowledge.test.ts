import { expect, test } from "bun:test"

import { describeSupplier, summariseSupplier, type SupplierRecord } from "./supplier-knowledge"

const day = (n: number) => new Date(Date.UTC(2026, 0, n))
const offer = (changes: Partial<NonNullable<SupplierRecord["quotation"]>> = {}) => ({
  currency: "CHF", leadTimeDays: 10, moq: null, reviewed: null, selected: false, submittedAt: day(3), totalPrice: "100.00", unitPrice: "10.00", ...changes,
})
const record = (changes: Partial<SupplierRecord> = {}): SupplierRecord => ({
  supplierId: "s", name: "Acme", quotation: null, sentAt: day(1), status: "SENT", ...changes,
})
const reviewed = {
  currency: "CHF", leadTimeDays: null, moq: null, paymentTerms: null, quantity: null, totalPrice: 100, unitPrice: null, validUntil: "2020-01-01",
}

test("no records, or only RFQs that never arrived, are no history", () => {
  expect(summariseSupplier([])).toBeNull()
  expect(summariseSupplier([record({ status: "BOUNCED" }), record({ status: "FAILED" }), record({ sentAt: null, status: "PENDING" })])).toBeNull()
})

test("a figure without records is null, not zero", () => {
  expect(summariseSupplier([record()])).toMatchObject({
    rfqsSent: 1, rfqsAnswered: 0, medianResponseHours: { value: null, n: 0 }, documentConflicts: { value: null, n: 0 }, medianLeadTimeDays: { value: null, n: 0 },
  })
})

test("several campaigns are counted together", () => {
  const knowledge = summariseSupplier([
    record({ quotation: offer({ selected: true }) }),
    record({ quotation: offer({ leadTimeDays: 20, submittedAt: day(5) }) }),
    record({ sentAt: day(9) }),
    record({ sentAt: null, quotation: offer({ leadTimeDays: null }) }),
  ])!
  expect(knowledge).toMatchObject({
    from: day(1), to: day(9), rfqsSent: 4, rfqsAnswered: 3, timesSelected: 1,
    medianResponseHours: { value: 72, n: 2 }, medianLeadTimeDays: { value: 15, n: 2 }, leadTimesFromDocuments: 0,
  })
})

test("a confirmed document replaces the typed lead time, and only differences from typed values are conflicts", () => {
  const knowledge = summariseSupplier([
    record({ quotation: offer({ reviewed }) }),
    record({ quotation: offer({ reviewed: { ...reviewed, leadTimeDays: 30, totalPrice: 120 } }) }),
  ])!
  expect(knowledge).toMatchObject({ documentConflicts: { value: 1, n: 2 }, medianLeadTimeDays: { value: 20, n: 2 }, leadTimesFromDocuments: 1 })
  expect(describeSupplier(knowledge)).toEqual([
    "Answered 2 of 2 RFQs so far.",
    "Median answer time: 2 days (2 answers).",
    "Median lead time: 20 days (2 offers, 1 from confirmed documents, the rest typed by the supplier).",
    "1 of 2 confirmed documents differed from what the supplier typed.",
    "Selected 0 times.",
    "This history is too short to show a pattern.",
  ])
})
