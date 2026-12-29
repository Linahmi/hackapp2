import { expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"

import { documentFields, type DocumentValues } from "./quotation-checks"
import { breakdown, buildReport, conflictCaseSchema, matchRun, measureRun, outcomeOf, percentile, readLabels, reportMarkdown, runSchema, scoreConflicts, scoreRows, wilson, type Label, type Run } from "./quotation-scoring"

const full: DocumentValues = {
  currency: "CHF", leadTimeDays: 14, moq: null, paymentTerms: "30 Tage netto", quantity: 50, totalPrice: 15620, unitPrice: 312.4, validUntil: null,
}
const row = (name: string, got: Partial<DocumentValues> | null = {}, meta?: Label["meta"]) => ({
  name, label: { ...full, meta }, values: got && { ...full, ...got },
})

test("the committed synthetic labels are valid and complete", () => {
  const folder = "evals/quotations/synthetic"
  const names = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name)
  const texts = Object.fromEntries(names.filter((n) => n.endsWith(".json")).map((n) => [n, readFileSync(`${folder}/${n}`, "utf8")]))
  const { labels, errors } = readLabels(names, texts)
  expect(errors).toEqual([])
  expect(Object.keys(labels)).toHaveLength(7)
  // The script lets results of synthetic documents be written outside private/.
  expect(Object.values(labels).every((l) => l.meta?.source === "synthetic")).toBe(true)
})

test("the generated benchmark is valid, synthetic and matches its generator", () => {
  const run = Bun.spawnSync(["bun", "run", "evals/quotations/generate.mjs", "--check"])
  expect(run.stderr.toString()).not.toContain("differs from the generator")
  expect(run.exitCode).toBe(0)
  for (const [split, count] of [["dev", 20], ["test", 40]] as const) {
    const folder = `evals/quotations/synthetic/${split}`
    const names = readdirSync(folder, { withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name)
    const texts = Object.fromEntries(names.filter((n) => n.endsWith(".json")).map((n) => [n, readFileSync(`${folder}/${n}`, "utf8")]))
    const { labels, errors } = readLabels(names, texts)
    expect(errors).toEqual([])
    expect(Object.keys(labels)).toHaveLength(count)
    expect(Object.values(labels).every((l) => l.meta?.source === "synthetic")).toBe(true)
    const cases = conflictCaseSchema.array().parse(JSON.parse(readFileSync(`evals/quotations/conflicts/${split}.json`, "utf8")))
    const byName = Object.fromEntries(Object.entries(labels).map(([n, l]) => [n.replace(/\.\w+$/, ""), { values: l, lines: l.lines }]))
    // With perfect reading every planted conflict must be found and no consistent document flagged.
    const { planted, falseAlarms } = scoreConflicts(cases, byName)
    expect(Object.values(planted).flatMap((p) => p.missed)).toEqual([])
    expect(falseAlarms).toEqual([])
  }
})

test("flat labels without metadata are valid, in any extension case", () => {
  const { labels, errors } = readLabels(["Offer.PDF", "Offer.json", ".DS_Store"], { "Offer.json": JSON.stringify(full) })
  expect(errors).toEqual([])
  expect(labels["Offer.PDF"]).toEqual(full)
})

test("each label problem names its file", () => {
  const errorsOf = (label: unknown) => readLabels(["a.pdf", "a.json"], { "a.json": typeof label === "string" ? label : JSON.stringify(label) }).errors
  expect(errorsOf({ ...full, moq: undefined })).toEqual(["a.json: moq: missing, use null when the document does not state it"])
  expect(errorsOf({ ...full, totalPrice: "15620" })[0]).toStartWith("a.json: totalPrice: ")
  expect(errorsOf({ ...full, total: 1 })[0]).toContain('"total"')
  expect(errorsOf({ ...full, meta: { lang: "de" } })[0]).toContain('"lang"')
  expect(errorsOf("{")[0]).toStartWith("a.json: not valid JSON")
  expect(readLabels(["a.pdf"], {}).errors).toEqual(["a.pdf: no label file a.json"])
  expect(readLabels(["a.json"], { "a.json": "{}" }).errors).toEqual(["a.json: label without a document"])
  expect(readLabels(["a.docx"], {}).errors[0]).toContain("unsupported file type")
  expect(readLabels(["a.pdf", "a.png", "a.json"], { "a.json": JSON.stringify(full) }).errors).toHaveLength(2)
})

test("comparison rules per field", () => {
  expect(outcomeOf("totalPrice", 1200, 1200.01)).toBe("correct")
  expect(outcomeOf("totalPrice", 1200, 1200.02)).toBe("wrong")
  expect(outcomeOf("unitPrice", 0.012, 0.015)).toBe("wrong") // prices below a cent matter
  expect(outcomeOf("leadTimeDays", 14, 10)).toBe("wrong")
  expect(outcomeOf("paymentTerms", "40 % à la commande", "40% À la commande.")).toBe("correct")
  expect(outcomeOf("paymentTerms", "Оплата 30 дней", "Аванс 30 дней")).toBe("wrong")
  expect(outcomeOf("moq", null, null)).toBe("absent")
  expect(outcomeOf("moq", null, 5)).toBe("invented")
  expect(outcomeOf("moq", 5, null)).toBe("missed")
})

test("counts, precision, recall and accuracy", () => {
  const s = scoreRows([row("a"), row("b", { totalPrice: 16885.22, moq: 10 }), row("c", { quantity: null }), row("d", { totalPrice: null })])
  expect(s.fields.totalPrice).toEqual({ correct: 2, absent: 0, wrong: 1, missed: 1, invented: 0, precision: 2 / 3, recall: 0.5, accuracy: 0.5 })
  expect(s.fields.moq).toEqual({ correct: 0, absent: 3, wrong: 0, missed: 0, invented: 1, precision: 0, recall: null, accuracy: 0.75 })
  expect(s.overall.accuracy).toBe(28 / 32)
  expect([s.correctDocuments, s.documentAccuracy]).toEqual([1, 0.25])
  // Wrong total is costly. An invented MOQ and a missed quantity are not.
  expect(s.errors.filter((e) => e.costly).map((e) => `${e.name} ${e.field}`)).toEqual(["b totalPrice"])
})

test("an unread document counts against the score", () => {
  const s = scoreRows([row("a", null)])
  expect(s.unread).toEqual(["a"])
  expect(s.correctDocuments).toBe(0)
  expect(s.overall).toMatchObject({ absent: 0, missed: 6, recall: 0, accuracy: 0, precision: null })
})

test("no documents gives no rates instead of NaN", () => {
  const s = scoreRows([])
  expect(s.overall).toMatchObject({ precision: null, recall: null, accuracy: null })
  expect([s.documentAccuracy, s.documentInterval, s.fieldInterval]).toEqual([null, null, null])
})

test("Wilson interval matches published values and stays within 0 and 1", () => {
  expect(wilson(0, 0)).toBeNull()
  const [low, high] = wilson(8, 10)!
  expect([low, high].map((x) => x.toFixed(3))).toEqual(["0.490", "0.943"])
  expect(wilson(0, 20)![0]).toBeCloseTo(0)
  expect(wilson(20, 20)![1]).toBeLessThanOrEqual(1)
  // The field interval counts documents, not their 8 fields.
  expect(scoreRows([row("a"), row("b")]).fieldInterval).toEqual(wilson(2, 2))
})

test("breakdown groups by metadata, unlabelled documents apart", () => {
  const groups = breakdown([row("a", {}, { language: "de" }), row("b", { currency: "EUR" }, { language: "fr" }), row("c")])
  expect(groups.filter((g) => g.key === "language")).toEqual([
    { key: "language", value: "de", documents: 1, correctDocuments: 1, fieldAccuracy: 1 },
    { key: "language", value: "fr", documents: 1, correctDocuments: 0, fieldAccuracy: 7 / 8 },
    { key: "language", value: "not labelled", documents: 1, correctDocuments: 1, fieldAccuracy: 1 },
  ])
})

// Hand-made predictions, not model output.
const stubRun = (documents: Record<string, Partial<DocumentValues>>, promptVersion = "v2", sha256 = "h"): Run =>
  runSchema.parse({
    promptVersion,
    documents: Object.fromEntries(
      Object.entries(documents).map(([name, values]) => [
        name, { sha256, readAt: "2027-01-01T00:00:00.000Z", model: "hand-made-stub", values: { ...full, ...values }, evidence: null, error: null },
      ]),
    ),
  })

test("predictions for other files are refused", () => {
  const labels = { "a.pdf": full }
  expect(matchRun(labels, { "a.pdf": "h" }, stubRun({ "a.pdf": {} }))).toHaveLength(1)
  expect(() => matchRun(labels, { "a.pdf": "new" }, stubRun({ "a.pdf": {} }))).toThrow("changed since")
  expect(() => matchRun(labels, { "a.pdf": "h" }, stubRun({}))).toThrow("not in the predictions file")
  expect(() => matchRun(labels, { "a.pdf": "h" }, stubRun({ "a.pdf": {}, "b.pdf": {} }))).toThrow("not in the folder")
})

test("the report warns about an old prompt and compares only unchanged documents", () => {
  const run = stubRun({ "a.pdf": {}, "b.pdf": { currency: "EUR" }, "c.pdf": {} })
  const previous = stubRun({ "a.pdf": { quantity: 5 }, "b.pdf": {} }, "v1")
  previous.documents["c.pdf"] = { ...run.documents["c.pdf"], sha256: "other" }
  const rows = matchRun({ "a.pdf": full, "b.pdf": full, "c.pdf": full }, { "a.pdf": "h", "b.pdf": "h", "c.pdf": "h" }, run)
  const report = buildReport({ rows, run, promptVersion: "v3", previous })
  expect(report.warnings).toEqual(["The run used prompt v2, but the app now uses v3."])
  expect(report.comparison).toMatchObject({ documents: 2, fixed: ["a.pdf quantity"], broken: ["b.pdf currency"] })
  // Always answering null is right only where the document states nothing.
  expect(report.baseline.overall.accuracy).toBe(2 / documentFields.length)
  const markdown = reportMarkdown(report)
  expect(markdown).toContain('- b.pdf, Currency: wrong, expected "CHF", got "EUR"')
  expect(reportMarkdown(buildReport({ rows, run, promptVersion: "v3", previous }))).toBe(markdown)
})

test("a warning about something else does not count as finding the conflict", () => {
  const quotation = { currency: "CHF", unitPrice: "312.40", totalPrice: "15620.00", leadTimeDays: 14, moq: null }
  const base = { document: "a", today: "2027-01-01", quotation, request: {} }
  const cases = [{ ...base, conflict: null }, { ...base, conflict: "typed_total", quotation: { ...quotation, totalPrice: "1" } }]
  expect(scoreConflicts(cases, { a: { values: full } })).toMatchObject({ controls: 1, flagged: 0, planted: { typed_total: { found: 1, cases: 1 } } })
  const misread = scoreConflicts(cases, { a: { values: { ...full, currency: "EUR", totalPrice: null } } })
  expect(misread).toMatchObject({ flagged: 1, planted: { typed_total: { found: 0, missed: ["a"] } } })
  expect(scoreConflicts(cases, { a: { values: null } }).planted.typed_total.found).toBe(0)
})

test("time and cost come from the recorded usage", () => {
  expect([percentile([3, 1, 2], 0.5), percentile([1, 2, 3, 4], 0.95), percentile([], 0.5)]).toEqual([2, 4, null])
  const read = { sha256: "", readAt: "2027-01-01T00:00:00Z", values: null, evidence: null, error: null, usage: { inputTokens: 1e6, outputTokens: 1e6 } }
  const cost = (model: string) => measureRun({ promptVersion: "v", documents: { a: { ...read, model } } }).costUsd
  expect(cost("gemini-3.1-flash-lite-preview")).toBeCloseTo(1.75)
  expect(cost("unknown-model")).toBeNull()
})
