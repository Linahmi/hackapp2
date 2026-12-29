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
    page("https://www.alpha-it.example.de/laptops/", "Alpha IT | Business laptops", shop, { links: ["https://alpha-it.example.de/contact"], score: 0.4 }),
    page("https://blog.example.com/best-laptops", "Laptop review", "Laptop benchmark and review article", { score: 0.9 }),
    page("https://empty.example.org", null, "Nothing here"),
    page("https://beta.example.com/catalog", "Beta - wholesale", "Wholesale notebook distributor, 16GB RAM, worldwide shipping", {
      highlights: ["Notebook 16GB RAM"],
      subpages: [{ text: "Contact sales for a volume discount" }],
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
const { runProcurementSearch } = await import("./procurement-search")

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

// The snapshot was written by the code as it was before scoring was split from fetching.
test("a full search returns the recorded response", async () => {
  expect(await runProcurementSearch(request)).toMatchSnapshot()
  expect(
    await runProcurementSearch({ ...request, ignoredFields: ["location", "specifications", "budget"], searchSettings: { resultCount: 2 } }),
  ).toMatchSnapshot()
})
