import type { PolicyEvaluation } from "@/lib/procurement-policy"

export function PolicyChecks({ policy }: { policy: PolicyEvaluation }) {
  const attention = policy.requiresApproval

  return (
    <div
      className="rounded-xl px-4 py-3"
      style={{ background: "var(--p-surface-alt)", border: "1px solid var(--p-border)" }}
    >
      <p
        className="text-[12px] font-semibold"
        style={{ color: attention ? "var(--p-ink)" : "var(--p-accent)" }}
      >
        {policy.blockedReason
          ? "Blocked by policy"
          : attention
            ? `Needs approval: ${policy.escalations[0].escalateTo}`
            : "Within policy"}
      </p>
      <ul className="mt-1.5 flex flex-col gap-1 text-[11px] leading-relaxed" style={{ color: "var(--p-ink-2)" }}>
        {[...policy.escalations.map((e) => ({ rule: e.rule, text: e.reason })), ...policy.notes].map((item) => (
          <li key={`${item.rule}-${item.text}`}>
            {item.text} <span className="font-mono text-[10px]" style={{ color: "var(--p-muted)" }}>{item.rule}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
