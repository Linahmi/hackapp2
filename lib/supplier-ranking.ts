/**
 * One company per key. Trade directories host many companies under one domain, so their company path counts.
 * shortcut: only "/company/<name>" paths are known, add other marketplaces when two sellers get merged.
 */
export function supplierKey(url: string) {
  if (!URL.canParse(url)) return url
  const { hostname, pathname } = new URL(url)
  const company = pathname.match(/\/company\/([^/]+)/)?.[1]
  return hostname.replace(/^www\./, "") + (company ? `/${company}` : "")
}

/** Below: offline measures for the supplier search benchmark (evals/search). Nothing in the app calls them. */
export type Judged = { grade: number; supplier: string }

const gain = (grade: number) => 2 ** grade - 1
const discounted = (grades: number[]) => grades.reduce((sum, grade, i) => sum + gain(grade) / Math.log2(i + 2), 0)

/** A second page of a company already shown takes a place and adds nothing. */
function withoutRepeats(ranked: Judged[]) {
  const seen = new Set<string>()
  return ranked.map(({ grade, supplier }) => (seen.has(supplier) ? 0 : (seen.add(supplier), grade)))
}

/** `pool` is everything retrieved for the request, including what a filter removed. Null when nothing in it is relevant. */
export function ndcg(ranked: Judged[], pool: Judged[], k: number) {
  const best = new Map<string, number>()
  for (const { grade, supplier } of pool) best.set(supplier, Math.max(grade, best.get(supplier) ?? 0))
  const ideal = discounted([...best.values()].sort((a, b) => b - a).slice(0, k))
  return ideal ? discounted(withoutRepeats(ranked).slice(0, k)) / ideal : null
}

export const precisionAt = (ranked: Judged[], k: number) =>
  withoutRepeats(ranked).slice(0, k).filter((grade) => grade >= 2).length / k

export const reciprocalRank = (ranked: Judged[]) => 1 / (ranked.findIndex((r) => r.grade >= 2) + 1 || Infinity)

/** Small seeded generator (mulberry32), so that intervals and the random baseline repeat exactly. */
export function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** Percentile bootstrap, 95%, resampling requests. For a paired comparison, pass the differences. */
export function bootstrapInterval(values: number[], draws = 5000): [number, number] {
  const random = seededRandom(1)
  const means = Array.from({ length: draws }, () =>
    mean(values.map(() => values[Math.floor(random() * values.length)])),
  ).sort((a, b) => a - b)
  return [means[Math.floor(draws * 0.025)], means[Math.ceil(draws * 0.975) - 1]]
}

/** Agreement between two graders beyond chance; a two-step disagreement costs four times a one-step one. */
export function quadraticKappa(pairs: [number, number][]) {
  const observed = mean(pairs.map(([a, b]) => (a - b) ** 2))
  const expected = mean(pairs.flatMap(([a]) => pairs.map(([, b]) => (a - b) ** 2)))
  return expected ? 1 - observed / expected : null
}
