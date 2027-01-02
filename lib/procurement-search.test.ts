import { expect, mock, test } from "bun:test"

import type { ExaResult } from "./procurement-search"

// Four query variants, four invented pages each: repeated URLs, a blog, a page with no evidence, a missing score.
const page = (url: string, title: string | null, text: string, extra: Partial<ExaResult> = {}): ExaResult => ({
  text,
  title,
  url,
  ...extra,
})
const shop = "Business laptops in stock. Request quote for bulk orders. Delivery in Germany, warranty, certified partner, pricing in EUR."
const pages = [
  [
    page("https://www.alpha-it.example.de/laptops/", "Alpha IT | Business laptops", shop, { extras: { links: ["https://alpha-it.example.de/contact"] }, score: 0.4 }),
    page("https://blog.example.com/best-laptops", "Laptop review", "Laptop benchmark and review article", { score: 0.9 }),
    page("https://empty.example.org", null, "Nothing here"),
    page("https://beta.example.com/catalog", "Beta - wholesale", "Wholesale notebook distributor, 16GB RAM, worldwide shipping", {
      highlights: ["Notebook 16GB RAM"],
      subpages: [{ url: "https://beta.example.com/about", text: "Contact sales for a volume discount" }],
    }),
  ],
  [page("https://www.alpha-it.example.de/laptops", "Alpha IT", "laptops", { score: 0.7 }), page("https://gamma.example.at", "Gamma", "Monitors and server racks, B2B procurement, sales, enterprise, reseller, quote")],
  [page("https://beta.example.com/catalog", "Beta", `${shop} Wholesale distributor, 16GB RAM`)],
  new Error("variant failed"),
]
let call = 0
mock.module("exa-js", () => ({
  default: class {
    async search() {
      const results = pages[call++ % pages.length]
      if (results instanceof Error) throw results
      return { results }
    }
  },
}))
process.env.EXA_API_KEY = "test"
const { rankCandidates, runProcurementSearch } = await import("./procurement-search")

const field = { confidence: 1, required: true }
const request = {
  completionPercentage: 100,
  detectedFields: [],
  fields: {
    budget: { ...field, budgetType: "total" as const, currency: "EUR", value: 90000 },
    deliveryDate: { ...field, value: "2030-03-01" },
    location: { ...field, country: "germany", validatedBy: "gazetteer", value: "berlin" },
    priority: { ...field, value: "medium" },
    quantity: { ...field, value: 120 },
    resourceType: { ...field, value: "Laptops" },
    specifications: { ...field, value: ["16GB RAM", "compatible with Dell docks"] },
  },
  ignoredFields: [],
  missingFields: [],
  normalizedValues: { budget: null, constraints: [], deliveryDate: null, location: null, priority: null, quantity: null, resourceType: null, specifications: [] },
  rawText: "120 laptops",
  readyToSubmit: true,
}

test("a full search returns the recorded response", async () => {
  expect(await runProcurementSearch(request)).toMatchSnapshot()
  expect(
    await runProcurementSearch({ ...request, ignoredFields: ["location", "specifications", "budget"], searchSettings: { resultCount: 2 } }),
  ).toMatchSnapshot()
})

const wanted = { constraints: [], ignoredFields: [], resourceType: "laptops", specifications: [] }

test("pages with weak evidence come last instead of disappearing", () => {
  const weak = page("https://weak.example.com", "Weak", "Notizbuecher")
  const urls = rankCandidates([weak, page("https://good.example.com", "Good", shop)], wanted).map((r) => r.url)
  expect(urls).toEqual(["https://good.example.com", "https://weak.example.com"])
})

test("one company takes one place", () => {
  const results = [page("https://a.example.com/1", "A", shop), page("https://a.example.com/2", "A", shop), page("https://b.example.com", "B", shop)]
  expect(rankCandidates(results, wanted).map((r) => r.domain)).toEqual(["a.example.com", "b.example.com"])
})

test("location names are not found inside other words", () => {
  const signals = (text: string, location: string, locationCountry: string) =>
    rankCandidates([page("https://shop.example.com", "Shop", text)], { ...wanted, location, locationCountry })[0].metricEvidence?.locationFit?.matchedSignals
  expect(signals("Laptop 16GB, high usage, state of the art", "Leeds", "United Kingdom")).toEqual([])
  expect(signals("Laptop 16GB, high usage, state of the art", "Austin", "United States")).toEqual([])
  expect(signals("Offices in the UK", "Leeds", "United Kingdom")).toEqual(["uk"])
})
