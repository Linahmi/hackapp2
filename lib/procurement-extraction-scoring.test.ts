import { expect, test } from "bun:test"

import dev from "../evals/requests/dev.json"
import unseen from "../evals/requests/review-test.json"
import held from "../evals/requests/test.json"
import { createEmptyProcurementExtraction, procurementFieldKeys } from "./procurement-extraction"
import {
  buildReport, caseSchema, contains, gate, gateOf, listResult, matchRun, outcomeOf, reliability, reportMarkdown, review, scoreRows, searchDate, searchPriority, signTest, toReading,
  type Case, type Reading, type Run,
} from "./procurement-extraction-scoring"

const TODAY = "2027-01-11"
const item: Case = {
  id: "x", language: "en", difficulty: "easy", tags: [], text: "20 laptops",
  label: {
    resourceType: "laptop|notebook", quantity: 20, budget: { amount: 30000, currency: "CHF", basis: "total" }, deliveryDate: "2027-02-26",
    location: "Geneva|Genève", country: "Switzerland", priority: "high", specifications: ["16gb"], constraints: [], either: ["hp"],
  },
}
const good: Reading = {
  resourceType: "laptops", quantity: 20, budget: { amount: 30000, currency: "CHF", basis: "unknown" }, deliveryDate: "2027-02-26", location: "Geneva, Switzerland",
  country: "Switzerland", priority: "urgent", specifications: ["16 GB RAM", "HP"], constraints: [],
  confidence: Object.fromEntries(procurementFieldKeys.map((f) => [f, 0.9])) as Reading["confidence"],
  filled: procurementFieldKeys.filter((f) => f !== "constraints"),
}
const labelled = (label: Partial<Case["label"]>): Case => ({ ...item, label: { ...item.label, ...label } })
const outcome = (field: Parameters<typeof outcomeOf>[0], got: Partial<Reading>, label: Partial<Case["label"]> = {}) =>
  outcomeOf(field, labelled(label), { ...good, ...got }, TODAY)

test("the committed requests are valid, and no request is in both sets", () => {
  const cases = [...caseSchema.array().parse(dev), ...caseSchema.array().parse(held), ...caseSchema.array().parse(unseen)]
  expect([dev.length, held.length]).toEqual([30, 60])
  expect(new Set(cases.map((c) => c.id)).size).toBe(135)
  expect(new Set(cases.map((c) => c.text)).size).toBe(135)
})

test("each field has its own idea of the same value", () => {
  expect(scoreRows([{ case: item, reading: good }], TODAY).errors).toEqual([])
  expect(outcome("quantity", { quantity: 21 })).toBe("wrong")
  expect(outcome("quantity", { quantity: 40 }, { quantity: [30, 40] })).toBe("correct")
  expect(outcome("quantity", { quantity: null })).toBe("missed")
  expect(outcome("quantity", {}, { quantity: null })).toBe("invented")
  expect(outcome("quantity", { quantity: null }, { quantity: null })).toBe("absent")
  expect(outcome("budget", { budget: { amount: 30000, currency: "CHF", basis: "per_unit" } })).toBe("wrong")
  // A guessed currency is an error even when the amount is right.
  expect(outcome("budget", {}, { budget: { amount: 30000, currency: null, basis: "total" } })).toBe("wrong")
  expect(outcome("resourceType", { resourceType: "laptop" }, { resourceType: "laptop + webcam" })).toBe("wrong")
  expect(outcome("location", { country: "United States" })).toBe("wrong")
  expect(outcome("location", { location: "Genève" })).toBe("correct")
  expect(outcome("location", { location: "Singapore", country: "Singapore" }, { location: "Singapore", country: "Singapore" })).toBe("correct")
  expect(outcome("deliveryDate", { deliveryDate: "2027-03-15" }, { deliveryDate: "2027-03-10/2027-03-20" })).toBe("correct")
  expect(outcome("deliveryDate", { deliveryDate: "2027-02-22/2027-02-28" }, { deliveryDate: "2027-02-22/2027-02-28" })).toBe("wrong")
  expect(outcomeOf("quantity", labelled({ quantity: null }), null, TODAY)).toBe("missed")
})

test("dates and priorities are read the way the search reads them", () => {
  expect(searchDate("asap", TODAY)).toBe(TODAY)
  expect(searchDate("in 3 weeks", TODAY)).toBe("2027-02-01")
  expect(searchDate("26 February 2027", TODAY)).toBe("2027-02-26")
  expect(searchDate("mi-mars", TODAY)).toBeNull()
  // The search only knows English words, so this urgent request would be treated as normal.
  expect(searchPriority("dringend")).toBe("medium")
  expect([searchPriority("urgent"), searchPriority("low")]).toEqual(["high", "low"])
})

test("list keys ignore spaces and accents but not longer numbers", () => {
  expect(contains("Mémoire 16 Go", "16gb|16go")).toBe(true)
  expect(contains("116 GB", "16gb")).toBe(false)
  expect(contains("LaserJet 4002, 3 Stück", "4002")).toBe(true)
  expect(contains("2,5 t", "2.5t")).toBe(true)
  expect(contains("15,000 rpm", "15000")).toBe(true)
  expect(contains("180 × 120 cm", "180x120")).toBe(true)
  expect(listResult("specifications", item, { ...good, specifications: ["HP", "blue"] })).toEqual({ found: 0, missing: ["16gb"], extra: ["blue"], entries: 2 })
})

test("the gate tells harmful passes, refused searches and needless blocks apart", () => {
  const at = (reading: Partial<Reading>, threshold = 0.55, label: Partial<Case["label"]> = {}) => gateOf({ case: labelled(label), reading: { ...good, ...reading } }, TODAY, threshold)
  expect(at({})).toEqual({ allowed: true, refused: false, complete: true, right: true, harmful: false })
  expect(at({ quantity: 200 })).toMatchObject({ allowed: true, harmful: true })
  expect(at({}, 0.95)).toMatchObject({ allowed: false, right: true, complete: true })
  expect(at({ deliveryDate: "mi-mars" })).toMatchObject({ allowed: true, refused: true, harmful: false })
  expect(at({ budget: { amount: 30000, currency: null, basis: "total" } }).allowed).toBe(false)
  expect(at({}, 0.55, { specifications: [] })).toMatchObject({ complete: false, harmful: true })
  expect(gate([{ case: item, reading: good }], TODAY, 0.95).needless).toMatchObject({ count: 1, n: 1 })
})

test("the review catches a wrong value only when text was shown, and says which values it did not mark", () => {
  const row = (id: string, got: Partial<Reading>, tags: string[] = []) => ({ case: { ...item, id, tags }, reading: { ...good, ...got } })
  const rows = [
    row("silent", { quantity: 21 }),
    row("marked", { quantity: 21, leftOut: ["USE 20, NOT 21"] }),
    row("unmarked", { priority: "low", leftOut: ["USE 20, NOT 21"] }),
    row("plain", { leftOut: ["thanks"] }, ["ordinary"]),
  ]
  expect(review(rows, TODAY)).toEqual({
    shown: ["marked", "unmarked", "plain"], shownOrdinary: ["plain"], harmful: ["silent", "marked", "unmarked"], harmfulUnseen: ["silent"],
    wrongFieldsShown: 2, wrongFieldsUnmarked: ["unmarked priority"],
  })
})

test("reliability compares confidence with how often values are right", () => {
  const r = reliability([{ case: item, reading: good }, { case: item, reading: { ...good, quantity: 1 } }], TODAY)
  expect(r.values).toBe(12)
  expect(r.ece).toBeCloseTo(Math.abs(0.9 - 11 / 12))
  expect(r.brier).toBeCloseTo((11 * 0.01 + 0.81) / 12)
})

test("the sign test matches the binomial", () => {
  expect(signTest(0, 0)).toBe(1)
  expect(signTest(5, 0)).toBeCloseTo(2 / 32)
  expect(signTest(3, 1)).toBeCloseTo(10 / 16)
})

const runOf = (reading: Reading | null, sha256 = "h"): Run => ({
  promptVersion: "v", mode: "verify", today: TODAY,
  requests: { x: { sha256, model: "gemini-3.1-flash-lite", ms: 5, calls: 1, inputTokens: 1e6, outputTokens: 1e6, reading, error: null, raw: null } },
})

test("a report covers costs, baselines and what changed", () => {
  const input = { cases: [item], hashes: { x: "h" }, run: runOf(good), previous: runOf(null), rules: [{ case: item, reading: good }] }
  const report = buildReport(input)
  expect(report.usage.usdPerRequest).toBe(1.75)
  expect(report.comparison).toMatchObject({ before: 0, after: 1, fixed: ["x"], broken: [] })
  expect(report.baselines.empty.allSingle.count).toBe(0)
  expect(reportMarkdown(report)).toContain("1 of 1 (100.0%")
  expect(() => matchRun([item], { x: "h" }, runOf(good, "other"))).toThrow("x: not in the predictions")
})

test("a value with confidence 0 is absent, as the app shows it", () => {
  expect(toReading({ ...createEmptyProcurementExtraction(), quantity: 4 }).quantity).toBeNull()
})
