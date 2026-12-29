"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import type { ActionFactor, ActionKind, RankedAction } from "@/lib/action-ranking"

type Action = Omit<RankedAction, "since">

const LABELS: Record<ActionKind, string> = {
  chase_rfq: "Write a reminder",
  review_quotation: "Check the document",
  decide_approval: "Review the approval",
  collect_quotation: "See the quotations",
  extend_link: "Extend by 30 days",
  decide_offer: "Compare and decide",
  ask_supplier: "Ask the supplier",
  find_alternatives: "Look for other suppliers",
  compare_requests: "See the other request",
}
const FACTOR_LABELS: Record<ActionFactor["name"], string> = { money: "Money at stake", urgency: "Urgency", blocking: "Work on hold" }

async function loadActions(): Promise<Action[] | null> {
  try {
    const res = await fetch("/api/actions")
    return res.ok ? ((await res.json()) as { actions: Action[] }).actions : null
  } catch {
    return null
  }
}

async function post(url: string, body: object) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // Feedback must survive the navigation that a click starts.
    keepalive: true,
  })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "That did not work. Try again.")
}

/** The user's ranked next steps. Shows nothing while there are none. */
export function ActionList() {
  const [actions, setActions] = useState<Action[] | null>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    loadActions().then(setActions)
  }, [])

  const accept = (key: string) => post("/api/actions", { key, decision: "accept" }).catch(() => {})

  async function run(key: string, work: () => Promise<string>) {
    setBusy(key)
    setMessage(null)
    try {
      setMessage({ text: await work() })
      // The button that had the focus is gone.
      heading.current?.focus()
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "That did not work. Try again.", error: true })
    } finally {
      // Also after a failure: the action may no longer apply.
      setActions(await loadActions())
      setBusy(null)
    }
  }

  const dismiss = (action: Action) =>
    run(action.key, async () => {
      await post("/api/actions", { key: action.key, decision: "dismiss" })
      return "Dismissed. It comes back only if the situation changes."
    })

  const extend = (action: Action) =>
    run(action.key, async () => {
      await accept(action.key)
      await post("/api/actions/extend-link", { rfqMessageId: action.rfqMessageId })
      return "The link in the original email works for 30 more days. No email was sent, so let the supplier know."
    })

  if (actions?.length === 0 && !message) return null

  const primaryClass = "inline-flex items-center rounded-full px-4 py-2 text-[12px] font-semibold text-white no-underline transition-opacity hover:opacity-80 disabled:opacity-40"
  const primaryStyle = { background: "var(--p-accent)" }

  return (
    <section aria-labelledby="next-steps" className="mb-8">
      <h2 id="next-steps" ref={heading} tabIndex={-1} className="mb-3 text-[15px] font-semibold focus:outline-none" style={{ color: "var(--p-ink)" }}>
        Next steps
      </h2>

      <p role="status" className={message ? "mb-3 text-[12px]" : "sr-only"} style={{ color: message?.error ? "var(--p-rose)" : "var(--p-ink-2)" }}>
        {message?.text}
      </p>

      {actions === null && (
        <p className="text-[12px]" style={{ color: "var(--p-muted)" }}>Next steps could not be loaded. Your requests are listed below.</p>
      )}

      <ol className="flex flex-col gap-3">
        {actions?.map((action) => {
          const label = LABELS[action.kind]
          return (
            <li key={action.key} className="rounded-2xl p-5" style={{ background: "var(--p-surface)", border: "1px solid var(--p-border)" }}>
              <p className="break-words text-[11px]" style={{ color: "var(--p-muted)" }}>{action.requestTitle}</p>
              <p className="mt-0.5 break-words text-[14px] font-medium" style={{ color: "var(--p-ink)" }}>{action.reason}</p>

              <div className="mt-3 flex flex-wrap items-center gap-4">
                {action.href === null ? (
                  <button onClick={() => extend(action)} disabled={busy !== null} className={primaryClass} style={primaryStyle}>
                    {busy === action.key ? "Working…" : label}
                  </button>
                ) : action.href.startsWith("mailto:") ? (
                  <a href={action.href} onClick={() => accept(action.key)} className={primaryClass} style={primaryStyle}>{label}</a>
                ) : (
                  <Link href={action.href} onClick={() => accept(action.key)} className={primaryClass} style={primaryStyle}>{label}</Link>
                )}
                <button
                  onClick={() => dismiss(action)}
                  disabled={busy !== null}
                  aria-label={`Dismiss: ${action.reason}`}
                  className="text-[12px] font-medium transition-opacity hover:opacity-70 disabled:opacity-40"
                  style={{ color: "var(--p-muted)" }}
                >
                  Dismiss
                </button>
              </div>

              <details className="mt-3 text-[11px]" style={{ color: "var(--p-ink-2)" }}>
                <summary className="cursor-pointer font-medium">Why this rank</summary>
                <p className="mt-2">Score {action.score} of 100</p>
                <ul className="mt-1 flex flex-col gap-1 leading-relaxed">
                  {action.factors.map((f) => (
                    <li key={f.name}>
                      {FACTOR_LABELS[f.name]}, {f.points} of {f.max}: {f.text}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 font-medium">Based on</p>
                <ul className="mt-1 flex flex-col gap-1 leading-relaxed">
                  {action.facts.map((f) => (
                    <li key={f.path} className="break-words">{f.text}</li>
                  ))}
                </ul>
              </details>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
