"use client"

import type { ReactNode } from "react"

import { normalizeCurrency } from "@/lib/procurement-currency"
import type { ProcurementFieldKey, ProcurementRequirementExtraction } from "@/lib/procurement-extraction"

const LABELS: Record<ProcurementFieldKey, string> = {
  resourceType: "item",
  quantity: "quantity",
  budget: "budget",
  deliveryDate: "delivery date",
  location: "delivery place",
  priority: "priority",
  specifications: "specifications",
  constraints: "conditions",
}
const inputClass = "mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground"

/** React escapes the passages, so they can only ever show as plain text. */
export function LeftOutText({ passages }: { passages: string[] }) {
  return (
    <div role="status" className="mt-3 rounded-md border border-border bg-muted p-3 text-xs text-muted-foreground">
      <p className="font-medium text-foreground">Not used: this looked like instructions to the software</p>
      {passages.map((passage) => (
        <blockquote key={passage} className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words border-l-2 border-border pl-2">
          {passage}
        </blockquote>
      ))}
      <p className="mt-2">If it belongs to your request, you can correct the values before the search starts.</p>
    </div>
  )
}

export function LeftOutReview({
  disabled,
  extraction,
  ignoredFields,
  onConfirm,
}: {
  disabled: boolean
  extraction: ProcurementRequirementExtraction
  ignoredFields: Set<ProcurementFieldKey>
  onConfirm: (form: FormData) => void
}) {
  const { budget, deliveryDate, location } = extraction
  const country = extraction.sourceSpans.find((span) => span.field === "location")?.country
  const day = deliveryDate?.normalized ?? ""

  const row = (field: ProcurementFieldKey, children: ReactNode) =>
    ignoredFields.has(field) ? null : (
      <div key={field}>
        {children}
        {/* Every value, because guessing which ones the text is about missed 4 of 26 wrong values in review-test. */}
        <label className="mt-1 flex items-center gap-2 text-xs text-foreground">
          <input type="checkbox" required aria-label={`I checked this against the text above: ${LABELS[field]}`} />
          I checked this against the text above.
        </label>
      </div>
    )

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onConfirm(new FormData(event.currentTarget))
      }}
    >
      <LeftOutText passages={extraction.leftOut} />
      <fieldset disabled={disabled} className="mt-3 grid gap-3 text-xs text-muted-foreground">
        <legend className="mb-2 text-sm font-medium text-foreground">Check these values before searching</legend>
        {row("resourceType", <label>Item<input name="resourceType" required defaultValue={extraction.resourceType ?? ""} className={inputClass} /></label>)}
        {row("quantity", <label>Quantity<input name="quantity" type="number" min="1" step="1" required defaultValue={extraction.quantity ?? ""} className={inputClass} /></label>)}
        {row(
          "budget",
          <div className="grid grid-cols-3 gap-2">
            <label>Budget<input name="amount" type="number" min="0.01" step="any" required defaultValue={budget?.amount ?? ""} className={inputClass} /></label>
            <label>Currency<input name="currency" required pattern="[A-Za-z]{3}" title="Three letters, for example CHF" defaultValue={normalizeCurrency(budget?.currency) ?? ""} className={inputClass} /></label>
            <label>
              Budget is
              <select name="basis" required defaultValue={budget?.basis === "unknown" ? "" : budget?.basis ?? ""} className={inputClass}>
                <option value="">Choose</option>
                <option value="total">in total</option>
                <option value="per_unit">per unit</option>
              </select>
            </label>
          </div>
        )}
        {row("deliveryDate", <label>Delivery date<input name="deliveryDate" type="date" required defaultValue={/^\d{4}-\d\d-\d\d$/.test(day) ? day : ""} className={inputClass} /></label>)}
        {row(
          "location",
          <div className="grid grid-cols-2 gap-2">
            <label>Delivery place<input name="location" required defaultValue={location ?? ""} className={inputClass} /></label>
            <label>Country<input name="country" required defaultValue={country ?? location ?? ""} className={inputClass} /></label>
          </div>
        )}
        {row(
          "priority",
          <label>
            Priority
            <select name="priority" required defaultValue={extraction.priority ?? ""} className={inputClass}>
              <option value="">Choose</option>
              <option value="high">high</option>
              <option value="medium">medium</option>
              <option value="low">low</option>
            </select>
          </label>
        )}
        {row("specifications", <label>Specifications, one per line<textarea name="specifications" required rows={3} defaultValue={extraction.specifications.join("\n")} className={inputClass} /></label>)}
        {row("constraints", <label>Conditions and delivery notes, one per line<textarea name="constraints" rows={3} defaultValue={extraction.constraints.join("\n")} className={inputClass} /></label>)}
        <button type="submit" className="justify-self-end rounded-full px-4 py-2 text-sm font-medium disabled:opacity-40" style={{ background: "var(--p-accent)", color: "white" }}>
          These values are right, search
        </button>
      </fieldset>
    </form>
  )
}
