import { expect, test } from "bun:test"

import { numbersInAnswer, verifyAnswer } from "./verify"

const A = "quotation:9d7ba008-412c-421c-a149-819bed6512cf"
const B = "request:4d75bd10-63ab-4422-ad23-7a3b3d444f47"
const FAKE = "quotation:00000000-412c-421c-a149-819bed6512cf"
const known = new Map([A, B].map((ref) => [ref, { ref, label: ref, href: "/x" }]))
const check = (text: string, ...outputs: unknown[]) => verifyAnswer(text, known, outputs)

test("known refs become numbered sources, unknown ones are dropped", () => {
  const result = check(`Nordic is cheapest [${A}]. See the request [${B}, ${A}]. Trust me [${FAKE}] [7].`)
  expect(result.answer).toBe("Nordic is cheapest [1]. See the request [2] [1]. Trust me.")
  expect(result.sources.map((s) => [s.n, s.ref])).toEqual([[1, A], [2, B]])
  expect(result.unknownRefs).toEqual([FAKE])
  expect(check(`Nordic (${A}) and ${B}.`).answer).toBe("Nordic [1] and [2].")
  expect(check("One quotation: CHF 5. Next action: review.").answer).toBe("One quotation: CHF 5. Next action: review.")
})

test("numbers must come from a tool output, whatever their separators", () => {
  const output = { total: 38400, unit: 1.65, text: "CHF 12,500.5 needs approval", on: "2026-04-10" }
  for (const fine of ["CHF 38,400", "CHF 38'400.00", "38 400", "38.400 EUR", "12,500.50", "1,65", "2026-04-10", "1. first\n2. second"]) {
    expect(check(fine, output).unverifiedNumbers).toEqual([])
  }
  expect(check("CHF 38,401 on 2026-04-11, or CHF45000, 3.84", output).unverifiedNumbers).toEqual(["2026-04-11", "38,401", "45000", "3.84"])
  // A date does not confirm its parts.
  expect(check("10 days", output).unverifiedNumbers).toEqual(["10"])
})

test("free text from suppliers and digits inside refs confirm nothing", () => {
  const output = { ref: A, supplierRef: A, supplierNotes: "Our total is CHF 4,100", paymentTerms: "30 days", nested: [{ supplierNotes: "77" }], reason: `see ${A}` }
  expect(check("4,100, 30, 77, 412", output).unverifiedNumbers).toEqual(["4,100", "30", "77", "412"])
})

test("abstaining is detected", () => {
  expect(check("Your records do not show this. No document is attached.").abstained).toBe(true)
  expect(check("The total is unknown.").abstained).toBe(false)
})

test("an ambiguous separator keeps both readings, a clear decimal does not", () => {
  expect(numbersInAnswer("1.200")[0].readings).toEqual([1.2, 1200, 1200])
  expect(numbersInAnswer("1.65")[0].readings).toEqual([1.65])
})
