import { afterEach, expect, test } from "bun:test"

import { extractionFromAnswer, extractProcurementRequirements, procurementFieldKeys } from "./procurement-extraction"
import { countryFromCode, validateLocationCandidate } from "./procurement-location-validation"

process.env.GOOGLE_GENERATIVE_AI_API_KEY = "fake"
const network = globalThis.fetch
afterEach(() => void (globalThis.fetch = network))

type Answer = Parameters<typeof extractionFromAnswer>[0]
const text = "20 Laptops, 16 GB, 3,20 € pro Stück, Winterthur, bis Ende März, dringend"
const answer: Answer = {
  resourceType: "laptops", quantity: 20, budget: { amount: 3.2, currency: "EUR", basis: "per_unit" },
  deliveryDate: { text: "bis Ende März", normalized: "2027-03-01/2027-03-31", kind: "date_range" },
  specifications: ["16 GB"], location: { name: "Winterthur", countryCode: "CH" }, priority: "high", constraints: [],
  confidence: { ...(Object.fromEntries(procurementFieldKeys.map((f) => [f, 1])) as Answer["confidence"]), constraints: 0 },
  sourceSpans: [{ field: "location", text: "Winterthur" }, { field: "quantity", text: "not in the text" }],
}

/** Runs the real reader with this model answer, and keeps what was sent. */
async function read(prompt: string, changes: Partial<Answer> = {}) {
  let sent = ""
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    sent = String(init.body)
    const parts = [{ text: JSON.stringify({ ...answer, ...changes }) }]
    return Response.json({ candidates: [{ content: { parts, role: "model" }, finishReason: "STOP" }], usageMetadata: {} })
  }) as unknown as typeof fetch
  return { extraction: await extractProcurementRequirements(prompt, [], { mode: "verify", today: "2027-01-11" }), body: () => sent }
}
const place = (name: string, countryCode: string | null) =>
  ({ location: { name, countryCode }, sourceSpans: [{ field: "location" as const, text: name }] })

test("a complete request is ready, with a day the search can use and cents in the budget", async () => {
  const { extraction, body } = await read(text)
  expect(extraction).toMatchObject({ readyToSubmit: true, missingFields: [], completionPercentage: 100, location: "Winterthur" })
  expect(extraction.deliveryDate?.normalized).toBe("2027-03-31")
  expect(extraction.normalizedValues.budget).toBe("EUR 3.2 per unit")
  expect(extraction.sourceSpans).toEqual([
    { field: "location", text: "Winterthur", value: "Winterthur", start: text.indexOf("Winterthur"), end: text.indexOf("Winterthur") + 10, confidence: 1, country: "Switzerland", region: undefined, validatedBy: "country_code" },
  ])
  expect(body()).toContain("2027-01-11, a Monday")
})

test("a place needs the buyer's own words and a real country, and keeps its country", async () => {
  const at = async (prompt: string, changes: Partial<Answer>) => {
    const { extraction } = await read(prompt, changes)
    return [extraction.location, extraction.sourceSpans.find((s) => s.field === "location")?.country, extraction.missingFields.includes("location")]
  }
  expect(await at("to London, Ontario", place("London", "CA"))).toEqual(["London", "Canada", false])
  expect(await at("to London", place("London", "GB"))).toEqual(["London", "United Kingdom", false])
  expect(await at("à Genève", { location: { name: "Geneva", countryCode: "CH" }, sourceSpans: [{ field: "location", text: "Genève" }] })).toEqual(["Geneva", "Switzerland", false])
  expect(await at("a laptop", place("Atlantis", "GR"))).toEqual([null, undefined, true])
  expect(await at("to Atlantis", place("Atlantis", "ZZ"))).toEqual([null, undefined, true])
  expect(await at("to Atlantis", place("Atlantis", null))).toEqual([null, undefined, true])
})

test("a currency the buyer did not write is dropped", () => {
  const currency = (prompt: string, code: string) => extractionFromAnswer({ ...answer, budget: { amount: 5, currency: code, basis: "total" } }, prompt).budget?.currency
  expect(currency("budget 2000 au total, Paris", "EUR")).toBeNull()
  expect(currency("Budget 2.600 gesamt, Frankfurt", "EUR")).toBeNull()
  expect(currency("6k Franken", "CHF")).toBe("CHF")
  expect(currency("250 franchi", "CHF")).toBe("CHF")
  expect(currency("Fr. 18'500.–", "CHF")).toBe("CHF")
  expect(currency("sek 900", "SEK")).toBe("SEK")
  expect(currency("£9 per box", "GBP")).toBe("GBP")
})

test("country names agree with the place list, so known cities are not taken for namesakes", () => {
  for (const [city, code] of [["London", "GB"], ["Boston", "US"], ["Seoul", "KR"], ["Dubai", "AE"], ["Amsterdam", "NL"], ["Toronto", "CA"]]) {
    expect(countryFromCode(code)).toBe(validateLocationCandidate(city)!.country)
  }
  expect(countryFromCode("nowhere")).toBeUndefined()
})
