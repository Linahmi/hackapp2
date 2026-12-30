import { expect, test } from "bun:test"

import { bestCost, lateRate, MEAN_CONFIDENCE, savings, simulateDay, systems, todaysOrder, totals, type Day, type Offer } from "./simulate"

const CHAIN = { doubt: true, confidence: true, shrinkage: true }
const offer = (o: Partial<Offer>): Offer => ({ request: 0, size: 100, typed: 100, document: null, orders: 0, late: 0, waiting: 1, truth: 100, lateRate: 0, ...o })
const days = Array.from({ length: 3000 }, (_, i) => simulateDay(500_000 + i, {}))
const offers = days.flatMap((d) => d.offers)
const share = <T,>(list: T[], is: (x: T) => boolean) => list.filter(is).length / list.length

test("the simulated days have the rates the protocol states", () => {
  const read = offers.filter((o) => o.document?.read)
  expect(share(offers, (o) => !!o.document)).toBeCloseTo(0.8, 1)
  expect(share(offers.filter((o) => o.document), (o) => o.document!.read === null)).toBeCloseTo(0.05, 1)
  expect(share(read, (o) => o.typed === o.truth)).toBeCloseTo(0.9, 1)
  expect(Math.abs(share(read, (o) => o.document!.read === o.truth) - MEAN_CONFIDENCE)).toBeLessThan(0.01)
  expect(offers.reduce((s, o) => s + o.lateRate, 0) / offers.length).toBeCloseTo(0.387, 1)
  const known = offers.filter((o) => o.orders)
  expect(known.length / offers.length).toBeCloseTo(0.75, 1)
  expect(Math.abs(known.reduce((s, o) => s + o.orders, 0) / known.length - 7)).toBeLessThan(0.2)
})

test("the chain's probabilities are right when its assumptions are", () => {
  const doubtful = offers.filter((o) => o.document?.read && o.document.read !== o.typed)
  const claimed = doubtful.reduce((s, o) => s + totals(o, false, CHAIN)[0][1], 0) / doubtful.length
  expect(Math.abs(claimed - share(doubtful, (o) => o.document!.read === o.truth))).toBeLessThan(0.02)
  const [low, high] = [offers.filter((o) => lateRate(o, true) < 0.3), offers.filter((o) => lateRate(o, true) > 0.6)]
  for (const group of [low, high]) expect(Math.abs(group.reduce((s, o) => s + lateRate(o, true) - o.lateRate, 0) / group.length)).toBeLessThan(0.01)
})

test("beliefs and savings by hand", () => {
  const doubted = offer({ typed: 100, document: { read: 80, confidence: 0.9 } })
  // 0.9 x 0.1 against 0.1 x 0.9 against 0.1 x 0.1.
  expect(totals(doubted, false, CHAIN).map(([, p]) => Math.round(p * 1000))).toEqual([474, 474, 53])
  expect(totals(doubted, false, { ...CHAIN, doubt: false })).toEqual([[100, 1]])
  expect(totals({ ...doubted, truth: 80 }, true, CHAIN)).toEqual([[80, 1]])
  // Expected 90, the rival costs 95. Half of the time the check shows 100, and switching saves 5.
  const day: Day = { seed: 1, lateCost: 0, offers: [offer({ typed: 100, document: { read: 80, confidence: 0.9 } }), offer({ typed: 95 })] }
  const mean = totals(day.offers[0], false, CHAIN).reduce((s, [v, p]) => s + v * p, 0)
  const saved = savings({ day, parts: CHAIN, checked: [false, false], expected: [mean, 95] }, 0)
  expect(saved).toBeCloseTo(0.474 * 5 + 0.053 * (100 / 0.9525 - 95), 1)
  expect(savings({ day, parts: CHAIN, checked: [false, false], expected: [mean, 50] }, 0)).toBe(0)
})

test("regret is never negative, and only lateness is left when everything is checked", () => {
  for (let seed = 0; seed < 200; seed++) {
    const day = simulateDay(seed + 900_000, {})
    const documents = day.offers.filter((o) => o.document).length
    const free = simulateDay(seed + 900_000, { lateCost: 0 })
    expect(bestCost(day)).toBeGreaterThan(bestCost(free))
    for (const [name, system] of Object.entries(systems)) {
      // The app's own ranking takes 17 ms per day.
      if (name === "today's order" && seed >= 30) continue
      const { regrets, hits } = system(day)
      regrets.forEach((r, n) => expect(r < 1e-6).toBe(hits[n] === 6))
      expect(regrets).toHaveLength(documents + 1)
      expect(Math.min(...regrets)).toBeGreaterThan(-1e-6)
      if (name !== "no checks") expect(system(free).regrets.at(-1)!).toBeCloseTo(0, 6)
    }
    if (seed < 30) expect(new Set(todaysOrder(day)).size).toBe(documents)
  }
})
