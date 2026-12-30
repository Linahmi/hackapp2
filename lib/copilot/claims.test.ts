import { expect, test } from "bun:test"

import { checkClaims } from "./claims"
import { verifyAnswer } from "./verify"

const N = "quotation:9d7ba008-412c-421c-a149-819bed6512cf"
const B = "quotation:dab7f30b-b680-4c8f-a159-e0813e6fb95f"
const R = "request:4d75bd10-63ab-4422-ad23-7a3b3d444f47"
const S = "supplier:15c91462-e1bc-4d74-a603-a871f6586a09"
const steps = [
  { name: "list_requests", output: { openRequests: 6, requests: [{ ref: R, title: "Cleaning services 2026", need: { quantity: 120, budget: { amount: 42000 } } }] } },
  {
    name: "compare_quotations",
    output: {
      requestRef: R, suppliersThatQuoted: 3, cheapest: { ref: N, supplierName: "Nordic" },
      quotations: [
        { ref: N, supplierRef: S, typedTotal: 38400, leadTimeDays: 30, submittedOn: "2026-03-05", document: null },
        { ref: B, typedTotal: 36000, leadTimeDays: null, supplierNotes: "Report 4,100", policy: { reasons: ["CHF 39,600 needs 2 quotations."] }, document: { total: 39600, paymentTerms: "45 days" } },
      ],
    },
  },
  { name: "supplier_history", output: { suppliers: [{ ref: S, history: { medianResponseHours: { value: 26, n: 4 } } }] } },
]
const check = (text: string) => checkClaims(text, steps, "2026-03-16").map((c) => [c.text, c.status])

test("a figure must stand in the field it names", () => {
  expect(check(`Nordic asks CHF 38'400.00 [${N}#typedTotal], sent on 2026-03-05 [${N}#submittedOn].`)).toEqual([["38'400.00", "match"], ["2026-03-05", "match"]])
  // Another supplier's figure, and another field of the same record. Both are in the records, so the present check lets them pass.
  for (const wrong of [`CHF 36,000 [${N}#typedTotal]`, `CHF 36,000 [${B}#document.total]`]) {
    expect(check(wrong)).toEqual([["36,000", "other value"]])
    expect(verifyAnswer(wrong, new Map(), steps.map((s) => s.output)).unverifiedNumbers).toEqual([])
  }
})

test("counts, budgets, text fields and medians can be named", () => {
  for (const right of [
    `6 requests [list_requests#openRequests]`, `a budget of 42,000 for 120 pieces [${R}#need.budget.amount, ${R}#need.quantity]`, `3 answered [${R}#suppliersThatQuoted]`,
    `It needs 2 quotations [${B}#policy.reasons]`, `45 days [${B}#document.paymentTerms]`, `26 hours [${S}#history.medianResponseHours] over 4 answers [${S}#history.medianResponseHours.n]`,
  ]) expect(check(right).every(([, status]) => status === "match")).toBe(true)
  expect(check(`4 hours [${S}#history.medianResponseHours]`)).toEqual([["4", "other value"]])
})

test("figures without a usable field are flagged", () => {
  expect(check(`38,400 [${N}] and 36,000`)).toEqual([["38,400", "no field named"], ["36,000", "no field named"]])
  expect(check(`38,400 [${N}#price], 4,100 [${B}#supplierNotes], 39,600 [${B}#document], 5 [quotation:00000000-412c-421c-a149-819bed6512cf#typedTotal]`).map(([, status]) => status)).toEqual(Array(4).fill("unknown field"))
  expect(check(`30 days [${B}#leadTimeDays]`)).toEqual([["30", "other value"]])
})

test("names, list numbers and today are no claims, and neighbouring citations count together", () => {
  expect(check(`1. Cleaning services 2026 [${R}], as of 2026-03-16.`)).toEqual([])
  expect(check(`38,400 against 36,000 [${N}#typedTotal] [${B}#typedTotal].`).map(([, status]) => status)).toEqual(["match", "match"])
})

test("fields disappear from the shown answer", () => {
  const known = new Map([[N, { ref: N, label: "Nordic", href: null }]])
  const shown = verifyAnswer(`CHF 38,400 [${N}#typedTotal], 30 days (${N}#leadTimeDays), one of 6 [list_requests#openRequests]. See ${N}#document.total.`, known, [])
  expect(shown).toMatchObject({ answer: "CHF 38,400 [1], 30 days [1], one of 6. See [1].", unknownRefs: [] })
})
