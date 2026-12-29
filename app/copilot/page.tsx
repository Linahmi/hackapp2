"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { ProcuraTopBar } from "@/app/components/procura-topbar"
import type { Proposal } from "@/lib/copilot/tools"
import type { VerifiedAnswer } from "@/lib/copilot/verify"

type Reply = Omit<VerifiedAnswer, "unknownRefs"> & { proposals: Proposal[]; tools: string[] }
type Turn = { question: string; reply: Reply | null }

const TOOL_LABELS: Record<string, string> = {
  list_requests: "Requests",
  get_request: "Request details",
  next_actions: "Next steps",
  compare_quotations: "Quotations",
  supplier_history: "Supplier history",
  draft_follow_up: "Email draft",
  propose_action: "Proposed action",
}
const EXAMPLES = ["What should I do first today, and why?", "Which suppliers have not answered yet?", "Compare the quotations for my latest request."]

const linkClass = "underline underline-offset-2 transition-opacity hover:opacity-70"
const buttonClass = "inline-flex items-center rounded-full px-4 py-2 text-[12px] font-semibold text-white no-underline transition-opacity hover:opacity-80 disabled:opacity-40"

function Source({ source }: { source: Reply["sources"][number] }) {
  return (
    <li className="break-words">
      [{source.n}] {source.href ? <Link href={source.href} className={linkClass}>{source.label}</Link> : source.label}
    </li>
  )
}

function ReplyView({ reply }: { reply: Reply }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl p-5" style={{ background: "var(--p-surface)", border: "1px solid var(--p-border)" }}>
      {/* Plain text on purpose: supplier text could otherwise add links or images. */}
      <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed" style={{ color: "var(--p-ink)" }}>{reply.answer}</p>

      {reply.unverifiedNumbers.length > 0 && (
        <p className="rounded-xl px-4 py-3 text-[12px]" style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a" }}>
          Not found in your records: {reply.unverifiedNumbers.join(", ")}. Check these figures before you use them.
        </p>
      )}

      {reply.proposals.map((proposal) => (
        <div key={proposal.title} className="rounded-xl p-4" style={{ background: "var(--p-surface-alt)", border: "1px solid var(--p-border)" }}>
          <p className="break-words text-[13px] font-medium" style={{ color: "var(--p-ink)" }}>{proposal.title}</p>
          <p className="mt-0.5 text-[12px]" style={{ color: "var(--p-ink-2)" }}>{proposal.detail}</p>
          {proposal.draft && (
            <p className="mt-3 whitespace-pre-wrap break-words text-[12px] leading-relaxed" style={{ color: "var(--p-ink)" }}>
              {proposal.draft.subject}
              {"\n\n"}
              {proposal.draft.body}
            </p>
          )}
          <a href={proposal.href} className={`mt-3 ${buttonClass}`} style={{ background: "var(--p-accent)" }}>
            {proposal.draft ? "Open in email" : "Open"}
          </a>
        </div>
      ))}

      <div className="text-[11px] leading-relaxed" style={{ color: "var(--p-ink-2)" }}>
        {reply.sources.length > 0 ? (
          <>
            <h3 className="font-semibold">Sources</h3>
            <ul>{reply.sources.map((source) => <Source key={source.ref} source={source} />)}</ul>
          </>
        ) : (
          !reply.abstained && <p>This answer cites no record.</p>
        )}
        {reply.tools.length > 0 && (
          <p className="mt-1">Looked at: {[...new Set(reply.tools)].map((name) => TOOL_LABELS[name] ?? name).join(", ")}</p>
        )}
      </div>
    </div>
  )
}

export default function CopilotPage() {
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState("")
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const busy = turns.at(-1)?.reply === null

  async function ask(text: string) {
    const content = text.trim()
    if (!content || busy) return
    setError(null)
    setQuestion("")
    setTurns([...turns, { question: content, reply: null }])
    // The server accepts 12 messages: five earlier questions with their answers, and this one.
    const history = turns.slice(-5).flatMap((turn) => [
      { role: "user", content: turn.question },
      { role: "assistant", content: turn.reply!.answer },
    ])
    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [...history, { role: "user", content }] }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data) throw new Error(data?.error ?? "The copilot could not answer. Try again in a moment.")
      setTurns([...turns, { question: content, reply: data as Reply }])
    } catch (err) {
      setTurns(turns)
      setQuestion(content)
      setError(err instanceof Error ? err.message : "The copilot could not answer. Try again in a moment.")
    }
    input.current?.focus()
  }

  return (
    <div className="min-h-svh" style={{ background: "var(--p-bg)" }}>
      <ProcuraTopBar />

      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-10">
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.03em]" style={{ color: "var(--p-ink)" }}>Copilot</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--p-ink-2)" }}>
            Ask about your requests, quotations and suppliers. It drafts and suggests. You send, select and approve.
          </p>
        </div>

        {turns.length === 0 && (
          <ul className="flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <li key={example}>
                <button
                  type="button"
                  onClick={() => ask(example)}
                  className="rounded-full px-4 py-2 text-left text-[12px] transition-opacity hover:opacity-70"
                  style={{ background: "var(--p-surface)", border: "1px solid var(--p-border-strong)", color: "var(--p-ink-2)" }}
                >
                  {example}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div role="log" aria-label="Conversation" className="flex flex-col gap-6">
          {turns.map((turn, i) => (
            <article key={i} className="flex flex-col gap-3">
              <h2 className="whitespace-pre-wrap break-words text-[14px] font-semibold" style={{ color: "var(--p-ink)" }}>{turn.question}</h2>
              {turn.reply ? (
                <ReplyView reply={turn.reply} />
              ) : (
                <p className="text-[13px]" style={{ color: "var(--p-muted)" }}>Reading your records…</p>
              )}
            </article>
          ))}
        </div>

        {error && (
          <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca" }}>{error}</p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask(question)
          }}
          className="flex flex-col items-start gap-3"
        >
          <label htmlFor="question" className="text-[12px] font-medium" style={{ color: "var(--p-ink-2)" }}>Your question</label>
          <textarea
            id="question"
            ref={input}
            rows={3}
            maxLength={2000}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                ask(question)
              }
            }}
            className="w-full resize-none rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-(--p-accent)"
            style={{ background: "var(--p-surface)", border: "1px solid var(--p-border-strong)", color: "var(--p-ink)" }}
          />
          <button type="submit" disabled={busy || !question.trim()} className={buttonClass} style={{ background: "var(--p-accent)" }}>
            {busy ? "Working…" : "Ask"}
          </button>
        </form>
      </main>
    </div>
  )
}
