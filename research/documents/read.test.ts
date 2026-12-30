import { expect, test } from "bun:test"

import { difference, flatten, secondQuestion } from "./read.mjs"

const reading = (total: string | null, amounts: (string | null)[]) => ({ header: { gross_amount: total }, rows: amounts.map((sub_amount) => ({ sub_amount })) })

test("the line check compares the rows with the total", () => {
  expect(difference(reading("$1,200.50", ["$1,000.00", "200.50"]))).toBe(0)
  expect(difference(reading("$300.00", ["$100.00", "$100.00"]))).toBe(-100)
  // Nothing to compare: no total, no rows, or a row without an amount.
  for (const unknown of [reading(null, ["$1.00"]), reading("$1.00", []), reading("$1.00", ["$1.00", null])]) expect(difference(unknown)).toBeNull()
})

test("the second question states the difference in the right direction", () => {
  expect(secondQuestion(reading("$300.00", ["$100.00"]), -200)).toContain("200.00 less than")
  expect(secondQuestion(reading("$300.00", ["$400.00"]), 100)).toContain("100.00 more than")
})

test("confidence is kept apart from the values", () => {
  const row = { channel: "7", program_desc: null, program_start_date: "1/2/20", program_end_date: "1/3/20", sub_amount: "$5.00" }
  const flat = flatten({ header: { gross_amount: { text: "$5.00", confidence: 90 }, agency: null }, rows: [{ ...row, confidence: 40 }] })
  expect(flat).toEqual({ header: { gross_amount: "$5.00", agency: null }, rows: [row], confidence: { header: { gross_amount: 90, agency: null }, rows: [40] } })
})
