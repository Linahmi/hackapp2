import { expect, test } from "bun:test"

import { buildQuotationReceivedHtml } from "./procurement-emails"

test("supplier text cannot add HTML to the confirmation email", () => {
  const attack = `<img src=x onerror="alert(1)">`
  const html = buildQuotationReceivedHtml({
    buyerName: attack,
    requestTitle: attack,
    rows: [["Notes", attack], ["Total price", attack]],
    submittedBy: attack,
    submittedRole: attack,
  })
  expect(html).not.toContain("<img")
  expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;")
})
