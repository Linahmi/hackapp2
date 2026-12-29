import { expect, test } from "bun:test"

import { evaluateAwardPolicy } from "./procurement-policy"

const today = new Date("2026-01-10T12:00:00Z")
const run = (
  totalPrice: string,
  over: { currency?: string; leadTimeDays?: number; quotes?: number; request?: object; status?: "ACTIVE" | "BLACKLISTED"; unitPrice?: string } = {},
) =>
  evaluateAwardPolicy({
    document: { attached: false, extracted: null, reviewed: null },
    quotation: { currency: over.currency ?? "CHF", leadTimeDays: over.leadTimeDays ?? null, totalPrice, unitPrice: over.unitPrice ?? String(Number(totalPrice) / ((over.request as { quantity?: number } | undefined)?.quantity ?? 1)) },
    quotesReceived: over.quotes ?? 3,
    request: over.request ?? null,
    supplier: { name: "Acme", status: over.status ?? "ACTIVE" },
    today,
  })
const roles = (r: ReturnType<typeof run>) => r.escalations.map((e) => `${e.rule}:${e.escalateTo}`)

test("approval tiers match hackapp's thresholds at each boundary", () => {
  const cases: [string, string, string, number, string][] = [
    ["CHF", "24999.99", "AT-006", 1, "Business Owner"],
    ["CHF", "25000.00", "AT-007", 2, "Procurement Manager"],
    ["CHF", "100000.00", "AT-008", 3, "Head of Category"],
    ["CHF", "500000.00", "AT-009", 3, "Head of Strategic Sourcing"],
    ["CHF", "5000000.00", "AT-010", 3, "CPO"],
    ["EUR", "24999.99", "AT-001", 1, "Business Owner"],
    ["EUR", "5000000.00", "AT-005", 3, "CPO"],
    ["USD", "27000.00", "AT-011", 1, "Business Owner"],
    ["USD", "27000.01", "AT-012", 2, "Procurement Manager"],
    ["USD", "5400000.01", "AT-015", 3, "CPO"],
  ]
  for (const [currency, total, rule, quotes, role] of cases) {
    const r = run(total, { currency })
    expect(r.tier).toEqual({ rule, quotesRequired: quotes })
    expect(roles(r)).toEqual([`${rule}:${role}`])
    expect(r.requiresApproval).toBe(role !== "Business Owner")
  }
})

test("a currency without tiers needs a human", () => {
  const r = run("10", { currency: "GBP" })
  expect(r.tier).toBeNull()
  expect(r.requiresApproval).toBe(true)
})

test("missing quotations are reported as a deviation", () => {
  expect(run("60000", { quotes: 1 }).escalations.map((e) => e.reason)).toContain("Only 1 of 2 required quotations received.")
  expect(run("60000", { quotes: 2 }).escalations).toHaveLength(1)
})

test("budget: per-unit budgets are multiplied, other currencies are not compared", () => {
  const budget = { amount: 100, currency: "CHF", type: "per_unit" }
  expect(run("1000", { request: { budget, quantity: 10 } }).requiresApproval).toBe(false)
  expect(roles(run("1001", { request: { budget, quantity: 10 } }))[0]).toBe("ER-001:Procurement Manager")
  expect(run("1001", { request: { budget } }).requiresApproval).toBe(false)
  expect(run("1001", { currency: "EUR", request: { budget, quantity: 10 } }).requiresApproval).toBe(false)
  const total = { amount: 1000, currency: "CHF", type: "total" }
  expect(roles(run("101001", { request: { budget: total } }))).toContain("ER-001:Head of Category")
  expect(roles(run("501001", { request: { budget: total } }))).toContain("ER-001:Head of Strategic Sourcing")
})

test("delivery: arriving on the due date is fine, one day later is not", () => {
  const request = { deliveryDate: "2026-01-20" }
  expect(run("10", { leadTimeDays: 10, request }).requiresApproval).toBe(false)
  expect(roles(run("10", { leadTimeDays: 11, request }))[0]).toBe("ER-004:Head of Category")
})

test("constraints, category and country rules", () => {
  expect(roles(run("10", { request: { constraints: ["Swiss data residency"] } }))[0]).toBe("ER-005:Head of Strategic Sourcing")
  expect(roles(run("10", { request: { resourceType: "influencer campaign" } }))[0]).toBe("ER-007:CPO")
  const r = run("10", { request: { locationCountry: "France", quantity: 51, resourceType: "mobile workstations" } })
  expect(r.notes.map((n) => n.rule)).toEqual(["CR-002", "GR-003"])
  expect(r.requiresApproval).toBe(false)
})

test("a restricted supplier is blocked", () => {
  expect(run("10", { status: "BLACKLISTED" }).blockedReason).toContain("Acme")
  expect(run("10").blockedReason).toBeNull()
})

test("a total that does not match unit price x quantity is noted, never blocked", () => {
  const total = (totalPrice: string, unitPrice: string, quantity?: number) => {
    const r = run(totalPrice, { request: { quantity }, unitPrice })
    expect(r.blockedReason).toBeNull()
    return r.notes.filter((n) => n.rule === "TOTAL").length
  }
  expect(total("1200.00", "10.00", 100)).toBe(1)
  expect(total("1000.00", "10.00", 100)).toBe(0)
  expect(total("100.00", "33.33", 3)).toBe(0) // rounded unit price
  expect(total("1200.00", "10.00")).toBe(0) // quantity unknown
})
