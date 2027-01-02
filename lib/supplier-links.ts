import { supplierKey } from "@/lib/supplier-ranking"

type Page = { extras?: { links?: string[] }; url: string }

export const CONTACT_TERMS = ["contact", "kontakt", "contatt"]
export const QUOTE_TERMS = ["quote", "quotation", "rfq", "devis", "offerte", "anfrage", "preventivo", "presupuesto"]

const isFile = /\.(jpe?g|png|gif|svg|webp|avif|ico|css|js|woff2?|mp4|zip)$/i

/** Web pages of the same supplier found on a search result. Exa also lists images, phone numbers, "#" and social media. */
export function pageLinks(result: Page & { subpages?: Page[] }) {
  const pages = [result, ...(result.subpages ?? [])]
  const links = [...pages.slice(1).map((page) => page.url), ...pages.flatMap((page) => page.extras?.links ?? [])]
  const found = new Set<string>()
  for (const link of links) {
    if (!URL.canParse(link)) continue
    const url = new URL(link)
    if (!/^https?:$/.test(url.protocol) || isFile.test(url.pathname)) continue
    url.hash = ""
    // In a trade directory this keeps the directory's own contact page out.
    if (supplierKey(url.href) === supplierKey(result.url)) found.add(url.href)
  }
  return [...found]
}

/** The first link for the earliest term. Only the path counts: "workshop.com" is not a shop page. */
export function findLink(links: string[], terms: string[]) {
  for (const term of terms) {
    const link = links.find((url) => new URL(url).pathname.toLowerCase().includes(term))
    if (link) return link
  }
}
