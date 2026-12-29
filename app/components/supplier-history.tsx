import { describeSupplier, type SupplierKnowledge } from "@/lib/supplier-knowledge"

/** SupplierKnowledge as it arrives in JSON. */
export type SupplierHistoryData = Omit<SupplierKnowledge, "from" | "to"> & { from: string | null; to: string | null }

/** `history` is null when the signed-in user has no records about this supplier. */
export function SupplierHistory({ history, name }: { history: SupplierHistoryData | null; name: string }) {
  return (
    <section
      aria-label={`Your history with ${name}`}
      className="rounded-xl px-4 py-3 text-[11px] leading-relaxed"
      style={{ background: "var(--p-surface-alt)", border: "1px solid var(--p-border)", color: "var(--p-ink-2)" }}
    >
      <h2 className="text-[12px] font-semibold" style={{ color: "var(--p-ink)" }}>Your history with this supplier</h2>
      {history ? (
        <>
          <ul className="mt-1.5 flex flex-col gap-1">
            {describeSupplier(history).map((line) => <li key={line}>{line}</li>)}
          </ul>
          {history.from && history.to && (
            <p className="mt-1.5" style={{ color: "var(--p-muted)" }}>
              From all your own requests, {new Date(history.from).toLocaleDateString()} to {new Date(history.to).toLocaleDateString()}.
            </p>
          )}
        </>
      ) : (
        <p className="mt-1.5">No history with this supplier in your own requests yet.</p>
      )}
    </section>
  )
}
