/** The simulated procurement day of PROTOCOL.md, and the systems compared on it. Nothing here is real data. */
import { rankActions } from "../../lib/action-ranking"

export const PRIOR = [0.475, 0.753] as const
const TYPED_RIGHT = 0.9
const LATE_COST = 0.1
/** Mean of an easy and a hard reading's chance of being right. */
export const MEAN_CONFIDENCE = 0.7 * (40 / 41) + 0.3 * (4 / 5.6)
/** What a wrongly typed total is on average, as a share of the true one. */
const TYPED_ERROR = 0.7 * 0.9 + 0.3 * 1.075

export type Scenario = { sigma?: number; typedRight?: number; lateCost?: number; errors?: number; confidence?: "flat" | "overconfident"; sameMistake?: boolean; changedSuppliers?: boolean }
export const scenarios: Record<string, Scenario> = {
  "base case": {},
  "flat confidence": { confidence: "flat" },
  overconfident: { confidence: "overconfident" },
  "harder documents": { errors: 3 },
  "careless suppliers": { typedRight: 0.75 },
  "same mistake twice": { sameMistake: true },
  "changed suppliers": { changedSuppliers: true },
  "close prices": { sigma: 0.04 },
  "far prices": { sigma: 0.3 },
  "lateness costs nothing": { lateCost: 0 },
  "lateness costs 30%": { lateCost: 0.3 },
}

export type Offer = {
  request: number
  size: number
  typed: number
  /** Null without a document. `read` is null when nothing was read. */
  document: { read: number | null; confidence: number } | null
  orders: number
  late: number
  waiting: number
  /** Hidden from the systems until the document is checked. */
  truth: number
  lateRate: number
}
export type Day = { offers: Offer[]; lateCost: number; seed: number }

// ── Random numbers that can be repeated ──

export function randomFrom(seed: number) {
  let state = Math.imul(seed + 1, 0x9e3779b1)
  const uniform = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform())
  // Marsaglia and Tsang, with the usual step for shapes below 1.
  const gamma = (shape: number): number => {
    if (shape < 1) return gamma(shape + 1) * (1 - uniform()) ** (1 / shape)
    const d = shape - 1 / 3
    for (;;) {
      const x = normal()
      const v = (1 + x / Math.sqrt(9 * d)) ** 3
      if (v > 0 && Math.log(1 - uniform()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v
    }
  }
  const beta = (a: number, b: number) => {
    const x = gamma(a)
    return x / (x + gamma(b))
  }
  return { uniform, normal, beta, between: (low: number, high: number) => low + (high - low) * uniform() }
}

/** Every scenario draws the same random numbers in the same order, so days with one seed differ only by the change. */
export function simulateDay(seed: number, { sigma = 0.12, typedRight = TYPED_RIGHT, lateCost = LATE_COST, errors = 1, confidence, sameMistake, changedSuppliers }: Scenario): Day {
  const { uniform, normal, beta, between } = randomFrom(seed)
  const cents = (n: number) => Math.round(n * 100) / 100
  const offers: Offer[] = []
  for (let request = 0; request < 6; request++) {
    const size = 20000 * Math.exp(normal())
    for (let left = 2 + Math.floor(uniform() * 4); left > 0; left--) {
      const truth = cents(size * Math.exp(sigma * normal()))
      const typedWrong = uniform() >= typedRight
      const wrongTotal = cents(truth * (uniform() < 0.7 ? between(0.8, 1) : between(1, 1.15)))
      const typed = typedWrong ? wrongTotal : truth
      const attached = uniform() < 0.8
      const missing = uniform() < 0.05
      const right = uniform() < 0.7 ? beta(40, 1) : beta(4, 1.6)
      const readWrong = uniform() < errors * (1 - right)
      const kind = uniform()
      const [low, high, slip] = [between(0.75, 1), between(1, 1.25), uniform() < 0.5 ? 10 : 0.1]
      const copied = uniform() < 0.5
      const misread = cents(truth * (kind < 0.5 ? low : kind < 0.8 ? high : slip))
      const read = sameMistake && typedWrong && (readWrong || copied) ? typed : readWrong ? misread : truth
      const known = uniform() >= 0.25
      const orders = Math.floor(Math.log(1 - uniform()) / Math.log(6 / 7)) + 1
      const before = beta(...PRIOR)
      let late = 0
      for (let n = 0; n < orders; n++) if (uniform() < before) late++
      const redrawn = beta(...PRIOR)
      const changed = uniform() < 0.5
      const waiting = Math.floor(uniform() * 14)
      const claimed = confidence === "flat" ? MEAN_CONFIDENCE : confidence === "overconfident" ? 1 - (1 - right) / 4 : right
      offers.push({
        request, size, typed, waiting,
        document: attached ? { read: missing ? null : read, confidence: claimed } : null,
        orders: known ? orders : 0,
        late: known ? late : 0,
        // Without a document, the typed total is what will be paid.
        truth: attached ? truth : typed,
        lateRate: changedSuppliers && changed ? redrawn : before,
      })
    }
  }
  return { offers, lateCost, seed }
}

// ── What a system believes ──

type Parts = { doubt: boolean; confidence: boolean; shrinkage: boolean }
/** Possible totals with their probabilities. */
export function totals(offer: Offer, checked: boolean, parts: Parts): [value: number, probability: number][] {
  const { document, typed, truth } = offer
  if (!document) return [[typed, 1]]
  if (checked) return [[truth, 1]]
  const { read } = document
  // As evaluateAwardPolicy: never below the typed total.
  if (!parts.doubt) return [[Math.max(typed, read ?? 0), 1]]
  const neither = typed / TYPED_ERROR
  if (read === null) return [[typed, TYPED_RIGHT], [neither, 1 - TYPED_RIGHT]]
  if (read === typed) return [[typed, 1]]
  const right = parts.confidence ? document.confidence : MEAN_CONFIDENCE
  const weights = [right * (1 - TYPED_RIGHT), (1 - right) * TYPED_RIGHT, (1 - right) * (1 - TYPED_RIGHT)]
  const sum = weights[0] + weights[1] + weights[2]
  return [[read, weights[0] / sum], [typed, weights[1] / sum], [neither, weights[2] / sum]]
}

export function lateRate({ late, orders }: Offer, shrinkage: boolean) {
  const [a, b] = PRIOR
  if (shrinkage) return (late + a) / (orders + a + b)
  return orders ? late / orders : a / (a + b)
}

const RULES: Parts = { doubt: false, confidence: false, shrinkage: false }

/** After 0, 1, 2... checks: the regret, and how many of the 6 requests got their best offer. */
export type Outcome = { regrets: number[]; hits: number[] }
type Choose = (state: State) => number
type State = { day: Day; parts: Parts; checked: boolean[]; expected: number[]; winners: number[]; open: number[] }

function run(day: Day, parts: Parts, choose: Choose | null): Outcome {
  const { offers, lateCost } = day
  const checked = offers.map(() => false)
  const lateness = offers.map((o) => lateRate(o, parts.shrinkage) * lateCost * o.size)
  const expect = (i: number) => totals(offers[i], checked[i], parts).reduce((sum, [v, p]) => sum + v * p, 0) + lateness[i]
  const expected = offers.map((_, i) => expect(i))
  const cost = offers.map((o) => o.truth + o.lateRate * lateCost * o.size)
  const members = Array.from({ length: 6 }, (_, r) => offers.flatMap((o, i) => (o.request === r ? [i] : [])))
  const least = (list: number[], values: number[]) => list.reduce((a, b) => (values[b] < values[a] ? b : a))
  const bestOffers = members.map((list) => cost[least(list, cost)])
  let open = offers.flatMap((o, i) => (o.document ? [i] : []))
  const documents = open.length
  const outcome: Outcome = { regrets: [], hits: [] }
  for (let n = 0; n <= documents; n++) {
    const winners = members.map((list) => least(list, expected))
    outcome.regrets.push(winners.reduce((sum, i, r) => sum + cost[i] - bestOffers[r], 0))
    outcome.hits.push(winners.filter((i, r) => cost[i] === bestOffers[r]).length)
    if (!choose || !open.length) continue
    const next = choose({ day, parts, checked, expected, winners, open })
    checked[next] = true
    expected[next] = expect(next)
    open = open.filter((i) => i !== next)
  }
  return outcome
}

// ── Choosing the next document ──

/** The first open document by these keys, highest first. Then the largest request, then the cheapest offer. */
const first = ({ open, day, expected }: State, key: (i: number) => number) =>
  open.reduce((a, b) => (key(b) - key(a) || day.offers[b].size - day.offers[a].size || expected[a] - expected[b]) > 0 ? b : a)
const inConflict = ({ document, typed }: Offer) => document!.read !== typed

/** What one check is expected to save: today's best expected cost minus the mean best expected cost after it. */
export function savings({ day, parts, checked, expected }: Pick<State, "day" | "parts" | "checked" | "expected">, i: number) {
  const offer = day.offers[i]
  const options = totals(offer, checked[i], parts)
  const mean = options.reduce((sum, [v, p]) => sum + v * p, 0)
  const lateness = expected[i] - mean
  let others = Infinity
  day.offers.forEach((o, j) => {
    if (o.request === offer.request && j !== i) others = Math.min(others, expected[j])
  })
  return Math.min(others, expected[i]) - options.reduce((sum, [v, p]) => sum + p * Math.min(others, v + lateness), 0)
}

const mostSaving: Choose = (state) => {
  const values = new Map(state.open.map((i) => [i, Math.round(savings(state, i) * 100)]))
  return first(state, (i) => values.get(i)!)
}

const TODAY = new Date("2026-03-16T12:00:00Z")
/** The order in which the app itself asks for these documents to be checked. */
export function todaysOrder(day: Day): number[] {
  const values = (totalPrice: number) => ({ currency: "CHF", unitPrice: null, totalPrice, quantity: null, leadTimeDays: null, moq: null, validUntil: null, paymentTerms: null })
  const requests = Array.from({ length: 6 }, (_, r) => ({
    id: `r${r}`, title: `Request ${r}`, status: "QUOTES_RECEIVED" as const, hasActiveSelection: false, messages: [],
    structuredData: { quantity: 1, budget: { amount: day.offers.find((o) => o.request === r)!.size, currency: "CHF", type: "total" }, resourceType: `item${r}` },
    quotations: day.offers.flatMap((o, i) =>
      o.request !== r ? [] : [{
        id: `q${i}`, currency: "CHF", leadTimeDays: 10, moq: null, supplierId: `s${i}`, supplier: { name: `Supplier ${i}`, status: "ACTIVE" as const },
        submittedAt: new Date(TODAY.getTime() - o.waiting * 86400000), totalPrice: String(o.typed), unitPrice: String(o.typed),
        document: { attached: !!o.document, extracted: o.document?.read ? values(o.document.read) : null, reviewed: null },
      }]),
  }))
  return rankActions({ approvals: [], requests }, TODAY).flatMap((a) => (a.kind === "review_quotation" ? [Number(a.key.split(":")[1].slice(1))] : []))
}

const CHAIN: Parts = { doubt: true, confidence: true, shrinkage: true }
export const systems: Record<string, (day: Day) => Outcome> = {
  "no checks": (day) => run(day, RULES, null),
  random: (day) => {
    const { uniform } = randomFrom(day.seed ^ 0x5bd1e995)
    return run(day, RULES, ({ open }) => open[Math.floor(uniform() * open.length)])
  },
  "today's order": (day) => {
    const order = todaysOrder(day)
    return run(day, RULES, ({ open }) => order.find((i) => open.includes(i))!)
  },
  "conflicts first": (day) => run(day, RULES, (s) => first(s, (i) => Number(inConflict(s.day.offers[i])))),
  "winner first": (day) => run(day, RULES, (s) => first(s, (i) => Number(s.winners.includes(i)))),
  "winner's conflicts first": (day) => run(day, RULES, (s) => first(s, (i) => (s.winners.includes(i) ? 1 + Number(inConflict(s.day.offers[i])) : 0))),
  "least confident first": (day) => run(day, RULES, (s) => first(s, (i) => { const d = s.day.offers[i].document!; return d.read === null ? 1 : -d.confidence })),
  "full chain": (day) => run(day, CHAIN, mostSaving),
  "chain without confidence": (day) => run(day, { ...CHAIN, confidence: false }, mostSaving),
  "chain without shrinkage": (day) => run(day, { ...CHAIN, shrinkage: false }, mostSaving),
  "chain without both": (day) => run(day, { ...CHAIN, confidence: false, shrinkage: false }, mostSaving),
}
/** Added after the test had been seen, so not part of its decision. */
export const afterwards: typeof systems = {
  "conflicts first, with shrinkage": (day) => run(day, { ...RULES, shrinkage: true }, (s) => first(s, (i) => Number(inConflict(s.day.offers[i])))),
}
export const SIMPLE_RULES = ["no checks", "random", "today's order", "conflicts first", "winner first", "winner's conflicts first"]

/** The true cost of the best offers of a day. */
export const bestCost = ({ offers, lateCost }: Day) =>
  Array.from({ length: 6 }, (_, r) => Math.min(...offers.filter((o) => o.request === r).map((o) => o.truth + o.lateRate * lateCost * o.size))).reduce((a, b) => a + b)
