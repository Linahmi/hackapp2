"use client"

import { useState } from "react"
import {
  documentFieldLabels,
  documentFields,
  type DocumentCheck as Check,
  type DocumentField,
  type DocumentValues,
  type Evidence,
} from "@/lib/quotation-checks"

type Result = {
  canReview: boolean
  checks: Check[]
  evidence: Record<DocumentField, Evidence | null>
  reviewedAt: string | null
  values: DocumentValues
}

const inputTypes: Partial<Record<DocumentField, string>> = { currency: "text", paymentTerms: "text", validUntil: "date" }

/** Reads a quotation's attached document and lets the buyer correct and confirm the values. */
export function DocumentCheck({ onChange, quotationId }: { onChange: () => void; quotationId: string }) {
  const [result, setResult] = useState<Result | null>(null)
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(method: "POST" | "PUT", values?: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/quotations/${quotationId}/document`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: values && JSON.stringify(values),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data) throw new Error(data?.error ?? "The document could not be checked.")
      setResult(data as Result)
      setEdited(false)
      onChange()
    } catch (err) {
      setError(err instanceof Error ? err.message : "The document could not be checked.")
    } finally {
      setBusy(false)
    }
  }

  function confirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    send("PUT", Object.fromEntries(documentFields.map((field) => {
      const text = String(form.get(field) ?? "").trim()
      return [field, text === "" ? null : inputTypes[field] ? text : Number(text)]
    })))
  }

  const alert = error && <p role="alert" className="text-[11px]" style={{ color: "var(--p-rose)" }}>{error}</p>

  if (!result) {
    return (
      <div className="flex flex-col gap-1.5">
        <button
          onClick={() => send("POST")}
          disabled={busy}
          className="self-start text-[11px] font-medium transition-opacity hover:opacity-70 disabled:opacity-50"
          style={{ color: "var(--p-accent)" }}
        >
          {busy ? "Reading the document…" : "Check document"}
        </button>
        {alert}
      </div>
    )
  }

  const saved = result.reviewedAt !== null && !edited

  return (
    <form
      onSubmit={confirm}
      onChange={() => setEdited(true)}
      className="flex flex-col gap-3 rounded-xl px-4 py-3 text-[11px]"
      style={{ background: "var(--p-surface-alt)", border: "1px solid var(--p-border)", color: "var(--p-ink-2)" }}
    >
      <p role="status" className="text-[12px] font-semibold" style={{ color: "var(--p-ink)" }}>
        {result.reviewedAt
          ? `Document values confirmed on ${new Date(result.reviewedAt).toLocaleDateString()}`
          : "Read by AI, not confirmed yet"}
      </p>

      <div role="status">
        {result.checks.length > 0 ? (
          <ul className="flex flex-col gap-1 leading-relaxed" style={{ color: "#92400e" }}>
            {result.checks.map((check) => <li key={check.text}>{check.text}</li>)}
          </ul>
        ) : (
          <p>No conflicts found in the values below.</p>
        )}
      </div>

      {documentFields.map((field) => {
        const evidence = result.evidence[field]
        return (
          <label key={field} className="flex flex-col gap-1">
            <span className="font-medium">{documentFieldLabels[field]}</span>
            <input
              name={field}
              type={inputTypes[field] ?? "number"}
              min={inputTypes[field] ? undefined : 0}
              step={inputTypes[field] ? undefined : field === "leadTimeDays" || field === "moq" ? 1 : "any"}
              defaultValue={result.values[field] ?? ""}
              readOnly={!result.canReview}
              className="h-8 w-full rounded-lg px-2 text-[12px] focus:outline-none focus:ring-2"
              style={{ background: "var(--p-surface)", border: "1px solid var(--p-border)", color: "var(--p-ink)" }}
            />
            <span className="break-words" style={{ color: "var(--p-muted)" }}>
              {evidence
                ? `“${evidence.quote}”${evidence.page ? ` (page ${evidence.page})` : ""}`
                : "Not found in the document"}
            </span>
          </label>
        )
      })}

      {result.canReview && (
        <>
          <p>Compare each value with the document before you confirm. The supplier&apos;s own figures stay unchanged.</p>
          <button
            type="submit"
            disabled={busy || saved}
            className="self-start rounded-full px-4 py-2 text-[12px] font-semibold text-white transition-opacity disabled:opacity-40"
            style={{ background: "var(--p-accent)" }}
          >
            {busy ? "Saving…" : saved ? "Saved" : result.reviewedAt ? "Save changes" : "Confirm values"}
          </button>
        </>
      )}
      {alert}
    </form>
  )
}
