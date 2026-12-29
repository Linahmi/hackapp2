import { expect, test } from "bun:test"

import { bootstrapInterval, ndcg, precisionAt, quadraticKappa, reciprocalRank, supplierKey } from "./supplier-ranking"

const judged = (...grades: number[]) => grades.map((grade, i) => ({ grade, supplier: `s${i}` }))

test("ndcg", () => {
  expect(ndcg(judged(3, 2, 0), judged(3, 2, 0), 3)).toBe(1)
  // DCG 0/1 + 7/log2(3), ideal 7
  expect(ndcg(judged(0, 3), judged(0, 3), 8)).toBeCloseTo(1 / Math.log2(3))
  // A good supplier the filter removed still counts in the ideal order.
  expect(ndcg(judged(1), [{ grade: 3, supplier: "removed" }, ...judged(1)], 8)).toBeLessThan(0.2)
  expect(ndcg(judged(0), judged(0), 8)).toBeNull()
})

test("a second page of the same supplier adds nothing", () => {
  const twice = [{ grade: 3, supplier: "a" }, { grade: 3, supplier: "a" }]
  expect(ndcg(twice, twice, 8)).toBe(1)
  expect(precisionAt(twice, 3)).toBeCloseTo(1 / 3)
})

test("reciprocal rank", () => {
  expect(reciprocalRank(judged(1, 0, 2))).toBeCloseTo(1 / 3)
  expect(reciprocalRank(judged(1, 0))).toBe(0)
})

test("kappa and bootstrap", () => {
  expect(quadraticKappa([[0, 0], [3, 3]])).toBe(1)
  expect(quadraticKappa([[0, 3], [3, 0]])).toBe(-1)
  expect(quadraticKappa([[2, 2], [2, 2]])).toBeNull()
  expect(bootstrapInterval([0.5, 0.5])).toEqual([0.5, 0.5])
  const [low, high] = bootstrapInterval([0, 1, 0, 1, 0, 1])
  expect(low).toBeLessThan(0.5)
  expect(high).toBeGreaterThan(0.5)
})

test("companies in a trade directory are different suppliers", () => {
  expect(supplierKey("https://www.wlw.com/en/company/a-1/products/x")).toBe("wlw.com/a-1")
  expect(supplierKey("https://www.shop.example/de/p1")).toBe("shop.example")
  expect(supplierKey("not a url")).toBe("not a url")
})
