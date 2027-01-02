import { expect, mock, test } from "bun:test"

import { CONTACT_TERMS, findLink, pageLinks, QUOTE_TERMS } from "./supplier-links"

const results = [{
  title: "Alpha",
  url: "https://alpha.example/laptops",
  text: "Laptops in stock",
  extras: { links: ["https://alpha.example/kontakt", "https://alpha.example/versand/delivery-iso"] },
}]
mock.module("exa-js", () => ({ default: class { async search() { return { results } } } }))
process.env.EXA_API_KEY = "test"
const { getProcurementCompanyDetails } = await import("./procurement-workflow")

test("only web pages on the supplier's own site are kept", () => {
  const links = ["tel:+41", "#top", "javascript:alert(1)", "mailto:a@alpha.example", "https://alpha.example/contact.jpg", "https://facebook.com/contact",
    "https://www.alpha.example/production-support", "https://alpha.example/kontakt#form", "https://alpha.example/kontakt"]
  const page = { url: "https://www.alpha.example/", extras: { links }, subpages: [{ url: "https://alpha.example/devis" }] }
  expect(pageLinks(page)).toEqual(["https://alpha.example/devis", "https://www.alpha.example/production-support", "https://alpha.example/kontakt"])
  expect(findLink(pageLinks(page), CONTACT_TERMS)).toBe("https://alpha.example/kontakt")
  expect(findLink(pageLinks(page), QUOTE_TERMS)).toBe("https://alpha.example/devis")
  expect(findLink(["https://contact-shop.example/about"], CONTACT_TERMS)).toBeUndefined()
})

test("a directory's own contact page is not the supplier's", () => {
  const url = "https://directory.example/company/alpha"
  expect(pageLinks({ url, extras: { links: ["https://directory.example/contact", `${url}/contact`] } })).toEqual([`${url}/contact`])
})

test("the details show the links found but never judge the supplier by them", async () => {
  const details = (domain: string) => getProcurementCompanyDetails({
    normalizedRequest: { constraints: [], ignoredFields: [], resourceType: "laptops", specifications: [] },
    selectedCompany: { companyName: "Alpha", domain, links: { website: "https://alpha.example" }, matchedFields: [], metrics: { complianceFit: 0, deliveryFit: 0 }, snippet: "", title: "Alpha", url: "https://alpha.example/laptops" },
  } as unknown as Parameters<typeof getProcurementCompanyDetails>[0])
  const { buyingLinks, ...withLinks } = await details("alpha.example")
  expect(buyingLinks.contactPages[0]).toEqual({ title: "Contact page", url: "https://alpha.example/kontakt" })
  results[0].extras.links = []
  const { buyingLinks: none, ...without } = await details("www.alpha.example") // another cache key
  expect(none.contactPages.map((link) => link.url)).not.toContain("https://alpha.example/kontakt")
  expect({ ...withLinks, company: null }).toEqual({ ...without, company: null })
})
