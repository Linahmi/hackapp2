import { expect, test } from "bun:test"

process.env.EXA_API_KEY = "fake"
process.env.GOOGLE_GENERATIVE_AI_API_KEY = "fake"
const { generateProcurementQuote } = await import("./procurement-workflow")

const metrics = { resourceFit: 0.5, bulkFit: 0.5, locationFit: 0.5, budgetFit: 0.5, complianceFit: 0.5, deliveryFit: 0.5, specificationFit: 0.5, reliability: 0.5 }
const quote = (resourceType: string, constraints: string[] = []) =>
  generateProcurementQuote({
    normalizedRequest: { resourceType, quantity: 50, budget: { amount: 20, currency: "EUR", type: "per_unit" }, location: "Limerick", specifications: ["waterproof"], constraints },
    rawText: "made-up request",
    selectedCompany: { title: "Alder Outdoor Ltd", supplierName: "Alder Outdoor Ltd", url: "https://alder.example", domain: "alder.example", matchedFields: [], metrics, highlights: [], evidence: [], warnings: [] },
  } as unknown as Parameters<typeof generateProcurementQuote>[0])

test.each(["picnic blankets", "laptops"])("the RFQ for %s tells the supplier what the buyer asked, not our estimates or notes", (item) => {
  const { documentText, email } = quote(item)
  for (const text of [documentText, email.body]) {
    expect(text).toContain("Limerick")
    expect(text).toContain("20 EUR per unit")
    expect(text).not.toMatch(/estimate|price range|evidence|will be added/i)
  }
})

test("conditions of the buyer are still passed on", () => {
  expect(quote("laptops", ["CE certified"]).email.body).toContain("CE certified")
})
