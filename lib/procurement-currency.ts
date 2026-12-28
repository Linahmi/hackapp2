export const MISSING_CURRENCY_MESSAGE = "Add a currency to your budget, for example CHF or EUR."

const CURRENCIES: [string, RegExp][] = [
  ["CHF", /(?<![a-z])(chf|francs?)(?![a-z])/],
  ["EUR", /€|(?<![a-z])(eur|euros?)(?![a-z])/],
  ["GBP", /£|(?<![a-z])(gbp|pounds?)(?![a-z])/],
  ["CAD", /(?<![a-z])(cad|canadian|ca?\$)/],
  ["AUD", /(?<![a-z])(aud|australian|au?\$)/],
  // A letter before "$" means another dollar (HK$, S$), so those are not guessed.
  ["USD", /(?<![a-z])(us)?\$|(?<![a-z])(usd|dollars?)(?![a-z])/],
]

/** Currency code named in the text, or null when it names none. Never guesses. */
export function normalizeCurrency(value?: string | null) {
  const text = value?.trim().toLowerCase() ?? ""
  const known = CURRENCIES.find(([, pattern]) => pattern.test(text))
  if (known) return known[0]
  return /^[a-z]{3}$/.test(text) ? text.toUpperCase() : null
}
