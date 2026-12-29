/**
 * What a quotation document says, compared with what the supplier typed and what the RFQ asked for.
 * Pure: no database, no network, no LLM. Safe to import from client components.
 */
import { z } from "zod"

export const documentValuesSchema = z.object({
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Currency must be a 3-letter code").nullable(),
  unitPrice: z.number().positive().nullable(),
  totalPrice: z.number().positive().nullable(),
  quantity: z.number().positive().nullable(),
  leadTimeDays: z.number().int().min(0).max(3650).nullable(),
  moq: z.number().int().min(0).nullable(),
  validUntil: z.iso.date().nullable(),
  paymentTerms: z.string().trim().min(1).max(500).nullable(),
})

export type DocumentValues = z.infer<typeof documentValuesSchema>
/** The priced lines and the discounts (negative) and charges between them and the total. Optional data beside the eight values. */
export const documentLinesSchema = z.object({
  items: z.array(z.object({ quantity: z.number(), unitPrice: z.number(), amount: z.number() })).min(1),
  adjustments: z.array(z.number()),
})
export type DocumentLines = z.infer<typeof documentLinesSchema>
export type DocumentField = keyof DocumentValues
/** Where the model says it read a value. Null when the document does not state it. */
export type Evidence = { quote: string; page: number | null }

export const documentFieldLabels: Record<DocumentField, string> = {
  currency: "Currency",
  unitPrice: "Unit price",
  totalPrice: "Total price",
  quantity: "Quantity",
  leadTimeDays: "Lead time (days)",
  moq: "MOQ",
  validUntil: "Valid until",
  paymentTerms: "Payment terms",
}
export const documentFields = Object.keys(documentFieldLabels) as DocumentField[]

/** Every number a text could contain, whatever its separators: 1'200.50, 1.200,50, 1 200,50, 1,200. */
export function numbersIn(text: string): number[] {
  const joined = text.match(/\d(?:[\d.,'’\s]*\d)?/g) ?? []
  const tokens = new Set([...joined, ...joined.flatMap((t) => t.split(/\s+/))])
  return [...tokens].flatMap((token) => {
    const t = token.replace(/[\s'’]/g, "")
    // Separators are ambiguous (1.200 is 1200 or 1.2), so keep both readings.
    return [t.replace(/[.,]/g, ""), t.replace(/,/g, ""), t.replace(/\./g, "").replace(",", ".")]
      .map(Number)
      .filter(Number.isFinite)
  })
}

export type DocumentCheck = { field: DocumentField; text: string }

const DAY_MS = 24 * 60 * 60 * 1000

export function checkDocument({
  document: doc,
  lines,
  quotation,
  request,
  today = new Date(),
}: {
  document: DocumentValues
  /** When given, the total is checked against the lines instead of unit price × quantity. */
  lines?: DocumentLines | null
  /** What the supplier typed in the response form. */
  quotation: { currency: string; leadTimeDays: number | null; moq: number | null; totalPrice: string; unitPrice: string }
  /** procurement_request.structured_data */
  request: unknown
  today?: Date
}): DocumentCheck[] {
  const rfq = (request ?? {}) as { budget?: { currency?: string }; deliveryDate?: string; quantity?: number }
  const checks: DocumentCheck[] = []
  const add = (field: DocumentField, text: string) => checks.push({ field, text })

  // ── Against what the supplier typed ──
  for (const field of ["currency", "unitPrice", "totalPrice", "leadTimeDays", "moq"] as const) {
    const typed = quotation[field]
    if (doc[field] == null || typed == null) continue
    const same = field === "currency" ? doc.currency === quotation.currency.toUpperCase() : Math.abs(Number(doc[field]) - Number(typed)) < 0.01
    if (!same) add(field, `${documentFieldLabels[field]}: the document says ${doc[field]}, but the supplier typed ${typed}.`)
  }

  // ── Within the document ──
  if (lines) {
    for (const { quantity, unitPrice, amount } of lines.items) {
      if (Math.abs(amount - quantity * unitPrice) > quantity * 0.005 + 0.01) {
        add("totalPrice", `A line says ${quantity} × ${unitPrice} is ${amount}, not ${(quantity * unitPrice).toFixed(2)}.`)
      }
    }
    const sum = [...lines.items.map((l) => l.amount), ...lines.adjustments].reduce((a, b) => a + b, 0)
    if (doc.totalPrice && Math.abs(doc.totalPrice - sum) > 0.05) {
      add("totalPrice", `The lines, discounts and charges add up to ${sum.toFixed(2)}, not ${doc.totalPrice}. Check for tax.`)
    }
  } else if (doc.unitPrice && doc.quantity && doc.totalPrice) {
    const expected = doc.unitPrice * doc.quantity
    // Unit prices are rounded to cents, so allow half a cent per unit.
    if (Math.abs(doc.totalPrice - expected) > doc.quantity * 0.005 + 0.01) {
      add("totalPrice", `${doc.quantity} × ${doc.unitPrice} is ${expected.toFixed(2)}, not ${doc.totalPrice}. Check for tax, delivery or discounts.`)
    }
  }
  if (doc.validUntil && doc.validUntil < today.toISOString().slice(0, 10)) {
    add("validUntil", `The offer expired on ${doc.validUntil}.`)
  }

  // ── Against the RFQ ──
  if (rfq.quantity && doc.quantity && doc.quantity !== rfq.quantity) {
    add("quantity", `The document quotes ${doc.quantity} units, but the RFQ asked for ${rfq.quantity}.`)
  }
  if (rfq.quantity && doc.moq && doc.moq > rfq.quantity) {
    add("moq", `The minimum order of ${doc.moq} is above the ${rfq.quantity} units requested.`)
  }
  if (rfq.budget?.currency && doc.currency && rfq.budget.currency.toUpperCase() !== doc.currency) {
    add("currency", `The document is in ${doc.currency}, but the RFQ budget is in ${rfq.budget.currency}.`)
  }
  if (rfq.deliveryDate && doc.leadTimeDays != null) {
    const arrival = Date.parse(today.toISOString().slice(0, 10)) + doc.leadTimeDays * DAY_MS
    if (arrival > Date.parse(rfq.deliveryDate)) {
      add("leadTimeDays", `Ordered today, a ${doc.leadTimeDays}-day lead time misses the ${rfq.deliveryDate} delivery date.`)
    }
  }
  return checks
}
