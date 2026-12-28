import { expect, test } from "bun:test"

import { normalizeCurrency } from "./procurement-currency"

test("reads the currency that was written", () => {
  const cases: [string, string][] = [
    ["CHF", "CHF"], ["CHF 60,000 total", "CHF"], ["60000chf", "CHF"], ["Swiss francs", "CHF"],
    ["€", "EUR"], ["5k euros", "EUR"], ["£200", "GBP"], ["$", "USD"], ["US$ 500", "USD"], ["dollars", "USD"],
    ["CA$ 40", "CAD"], ["Canadian dollars", "CAD"], ["AUD", "AUD"], ["sek", "SEK"],
  ]
  for (const [text, code] of cases) expect(`${text}: ${normalizeCurrency(text)}`).toBe(`${text}: ${code}`)
})

test("never guesses a currency", () => {
  for (const text of [undefined, null, "", "60000", "budget of 60k", "HK$ 500", "European supplier"]) {
    expect(normalizeCurrency(text)).toBeNull()
  }
})
