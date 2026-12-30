/**
 * The copilot's tools. They read records and prepare drafts or links; none of them writes, emails,
 * selects or approves. Data access is injected, so the evaluation runs the same code on fixtures.
 */
import { tool } from "ai"
import { z } from "zod"

import type { MessageStatus, RequestStatus, SupplierStatus } from "@/db/procurement-schema"
import { rankActions, type ActionSnapshot } from "@/lib/action-ranking"
import { evaluateAwardPolicy } from "@/lib/procurement-policy"
import { checkDocument, type DocumentLines } from "@/lib/quotation-checks"
import type { SupplierKnowledge } from "@/lib/supplier-knowledge"
import { numbersInAnswer, numbersInRecords } from "./verify"

// ── Data the tools need ──

type RequestRow = { id: string; status: RequestStatus; structuredData: unknown; title: string; userId: string | null }

export type RequestDetail = RequestRow & {
  createdAt: Date
  messages: {
    id: string
    sentAt: Date | null
    status: MessageStatus
    subject: string
    supplier: { name: string; status: SupplierStatus }
    supplierEmail: string
    supplierId: string
  }[]
  quotations: (ActionSnapshot["requests"][number]["quotations"][number] & { documentLines?: DocumentLines | null; notes: string | null; rfqMessageId: string })[]
  selection: { quotationId: string; status: string; selectedAt: Date; justification: string } | null
}

export type CopilotData = {
  /** Open requests this user owns, newest first. */
  listOpenRequests(userId: string): Promise<(RequestRow & { quotedSupplierIds: string[] })[]>
  /** Not scoped: the tools check who may read the result. */
  getRequest(requestId: string): Promise<RequestDetail | null>
  isApprover(userId: string, requestId: string): Promise<boolean>
  /** Suppliers this user sent an RFQ to. */
  listSuppliers(userId: string): Promise<{ id: string; name: string; status: SupplierStatus }[]>
  getActionSnapshot(userId: string): Promise<ActionSnapshot>
  listDismissed(userId: string, keys: string[]): Promise<Set<string>>
  getSupplierKnowledge(userId: string, supplierIds: string[]): Promise<SupplierKnowledge[]>
}

export type Source = { ref: string; label: string; href: string | null }
export type Proposal = { title: string; detail: string; href: string; draft: { subject: string; body: string } | null }

export type CopilotContext = {
  /** From the session. No tool takes a user id as input. */
  userId: string
  data: CopilotData
  today: Date
  /** What the user wrote, so that a draft may use the user's own figures. */
  userText: string
  /** Filled by the tools: the only records an answer may cite. */
  sources: Map<string, Source>
  /** Filled by the tools, shown to the user as links and drafts to act on. */
  proposals: Map<string, Proposal>
}

// ── Helpers ──

/** One line, without control or invisible characters, which can hide instructions. */
export const clean = (text: string, max: number) => text.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, max)
const day = (date: Date) => date.toISOString().slice(0, 10)
/** PENDING_APPROVAL becomes "pending approval". */
const words = (status: string) => status.toLowerCase().replaceAll("_", " ")
/** "BoxMaster AG" is also named by "BoxMaster". */
const shortName = (name: string) => clean(name, 80).toLowerCase().replace(/(?<=\S)\s+(?:ag|sa|sas|gmbh|ltd|llc|inc|s[àa]rl|bv|plc|spa|srl)(?!\p{L}).*$/u, "")
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits
const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i
const NOT_FOUND = { error: "Not found in this user's records." }
class NotFound extends Error {}

function idOf(ref: string) {
  const id = ref.match(UUID)?.[0].toLowerCase()
  if (!id) throw new NotFound()
  return id
}

const needSchema = z
  .object({
    resourceType: z.string().nullable().catch(null),
    quantity: z.number().nullable().catch(null),
    budget: z.object({ amount: z.number(), currency: z.string(), type: z.string() }).nullable().catch(null),
    deliveryDate: z.string().nullable().catch(null),
    location: z.string().nullable().catch(null),
  })
  .catch({ resourceType: null, quantity: null, budget: null, deliveryDate: null, location: null })

async function openRequest({ data, userId, sources }: CopilotContext, ref: string) {
  const id = idOf(ref)
  const request = await data.getRequest(id)
  // The same answer whether the request does not exist or belongs to somebody else.
  if (!request) throw new NotFound()
  const isOwner = request.userId === userId
  if (!isOwner && !(await data.isApprover(userId, id))) throw new NotFound()
  const href = `/requests/${id}/compare`
  sources.set(`request:${id}`, { ref: `request:${id}`, label: clean(request.title, 80), href })
  return { request, isOwner, href }
}

async function currentActions({ data, userId, today }: CopilotContext) {
  const ranked = rankActions(await data.getActionSnapshot(userId), today)
  const dismissed = await data.listDismissed(userId, ranked.map((a) => a.key))
  // The full key also holds the state behind the action. Kind and record are enough to name it.
  return ranked
    .filter((a) => !dismissed.has(a.key))
    .map((a) => ({ ...a, ref: `action:${a.key.split(":").slice(0, 2).join(":")}` }))
}

/** `supplierName`, `supplierNotes` and `paymentTerms` hold words that suppliers wrote. */
const supplierName = z.string()
const request = z.string().max(200).describe("The ref of a request, such as request:<id>.")
const errorSchema = z.object({ error: z.string() })

/** Runs a tool and keeps only the declared fields, so a new database column cannot reach the model by accident. */
function guard<I, O extends z.ZodType>(output: O, run: (input: I) => Promise<z.input<O>>) {
  return async (input: I): Promise<z.output<O> | z.output<typeof errorSchema>> => {
    try {
      return output.parse(await run(input))
    } catch (error) {
      if (error instanceof NotFound) return NOT_FOUND
      console.error("[copilot] tool failed", error)
      return { error: "This could not be loaded." }
    }
  }
}

// ── Outputs ──

const requestSummary = z.object({
  ref: z.string(),
  title: z.string(),
  role: z.enum(["buyer", "approver"]),
  status: z.string(),
  need: needSchema,
  suppliersThatQuoted: z.number().nullable(),
})
const listOutput = z.object({ openRequests: z.number(), requests: z.array(requestSummary) })

const requestOutput = requestSummary.extend({
  createdOn: z.string(),
  suppliersContacted: z.number(),
  suppliersWithoutAnswer: z.number(),
  messages: z.array(
    z.object({ ref: z.string(), supplierRef: z.string(), supplierName, status: z.string(), sentOn: z.string().nullable(), quoted: z.boolean() }),
  ),
  selection: z
    .object({ quotationRef: z.string(), supplierName, status: z.string(), selectedOn: z.string(), justification: z.string() })
    .nullable(),
})

const actionsOutput = z.object({
  totalActions: z.number(),
  actions: z.array(
    z.object({
      ref: z.string(),
      requestRef: z.string(),
      requestTitle: z.string(),
      kind: z.string(),
      reason: z.string(),
      score: z.number(),
      why: z.array(z.string()),
      waitingSince: z.string(),
    }),
  ),
})

const compareOutput = z.object({
  requestRef: z.string(),
  requestTitle: z.string(),
  suppliersThatQuoted: z.number(),
  cheapest: z.object({ ref: z.string(), supplierName }).nullable().describe("Lowest amount among suppliers that may be selected."),
  fastest: z.object({ ref: z.string(), supplierName }).nullable(),
  note: z.string().nullable(),
  quotations: z.array(
    z.object({
      ref: z.string(),
      supplierRef: z.string(),
      supplierName,
      currency: z.string(),
      typedTotal: z.number(),
      amountUsedForPolicy: z.number(),
      aboveCheapest: z.object({ amount: z.number(), percent: z.number() }).nullable(),
      unitPrice: z.number(),
      leadTimeDays: z.number().nullable(),
      minimumOrder: z.number().nullable(),
      submittedOn: z.string(),
      supplierNotes: z.string().nullable(),
      policy: z.object({
        canBeSelected: z.boolean(),
        needsApproval: z.boolean(),
        mostSeniorApprover: z.string().nullable(),
        quotationsRequired: z.number().nullable(),
        reasons: z.array(z.string()),
        notes: z.array(z.string()),
      }),
      document: z
        .object({
          state: z.enum(["not read yet", "read, not confirmed", "confirmed by the buyer"]),
          total: z.number().nullable(),
          currency: z.string().nullable(),
          quantity: z.number().nullable(),
          leadTimeDays: z.number().nullable(),
          validUntil: z.string().nullable(),
          paymentTerms: z.string().nullable(),
          problems: z.array(z.string()),
        })
        .nullable()
        .describe("Null when no document is attached."),
    }),
  ),
})

const observation = z.object({ value: z.number().nullable(), n: z.number() })
const historyOutput = z.object({
  suppliers: z.array(
    z.object({
      ref: z.string(),
      supplierName,
      status: z.string(),
      history: z
        .object({
          from: z.string().nullable(),
          to: z.string().nullable(),
          rfqsSent: z.number(),
          rfqsAnswered: z.number(),
          medianResponseHours: observation,
          documentConflicts: observation,
          medianLeadTimeDays: observation,
          timesSelected: z.number(),
        })
        .nullable()
        .describe("Null means there is no history. That is neither good nor bad."),
    }),
  ),
})

const proposalOutput = z.object({ shownToUser: z.boolean(), title: z.string(), detail: z.string() })

// ── Tools ──

export function createCopilotTools(ctx: CopilotContext) {
  const { data, userId, today, sources, proposals } = ctx
  const cite = (ref: string, label: string, href: string | null) => {
    sources.set(ref, { ref, label: clean(label, 120), href })
    return ref
  }

  const describe = (row: RequestRow, role: "buyer" | "approver", quoted: string[] | null) => ({
    ref: cite(`request:${row.id}`, row.title, `/requests/${row.id}/compare`),
    title: clean(row.title, 160),
    role,
    status: words(row.status),
    need: row.structuredData as z.input<typeof needSchema>,
    suppliersThatQuoted: quoted && new Set(quoted).size,
  })

  return {
    list_requests: tool({
      description: "Lists the user's open requests, and requests waiting for the user's approval. Use it to find a request by title.",
      inputSchema: z.object({}),
      outputSchema: listOutput.or(errorSchema),
      execute: guard(listOutput, async () => {
        const [own, { approvals }] = await Promise.all([data.listOpenRequests(userId), data.getActionSnapshot(userId)])
        const toApprove = new Map(approvals.map((a) => [a.request.id, { ...a.request, userId: null }]))
        const requests = [
          ...own.map((r) => describe(r, "buyer", r.quotedSupplierIds)),
          ...[...toApprove.values()].filter((r) => !own.some((o) => o.id === r.id)).map((r) => describe(r, "approver", null)),
        ]
        // shortcut: 40 requests reach the model, add a search input when buyers have more open.
        return { openRequests: requests.length, requests: requests.slice(0, 40) }
      }),
    }),

    get_request: tool({
      description: "One request: what is needed, which suppliers were contacted, who has not answered, and which supplier is selected. It holds no prices, approval rules or number of quotations required: compare_quotations does.",
      inputSchema: z.object({ request }),
      outputSchema: requestOutput.or(errorSchema),
      execute: guard(requestOutput, async (input: { request: string }) => {
        const { request: row, isOwner, href } = await openRequest(ctx, input.request)
        const quoted = new Set(row.quotations.map((q) => q.supplierId))
        const contacted = new Set(row.messages.map((m) => m.supplierId))
        const chosen = row.quotations.find((q) => q.id === row.selection?.quotationId)
        return {
          ...describe(row, isOwner ? "buyer" : "approver", [...quoted]),
          createdOn: day(row.createdAt),
          suppliersContacted: contacted.size,
          suppliersWithoutAnswer: [...contacted].filter((id) => !quoted.has(id)).length,
          messages: row.messages.slice(0, 20).map((m) => ({
            ref: cite(`message:${m.id}`, `RFQ to ${m.supplier.name}`, href),
            supplierRef: cite(`supplier:${m.supplierId}`, m.supplier.name, href),
            supplierName: clean(m.supplier.name, 80),
            status: words(m.status),
            sentOn: m.sentAt && day(m.sentAt),
            quoted: quoted.has(m.supplierId),
          })),
          selection:
            row.selection && chosen
              ? {
                  quotationRef: cite(`quotation:${chosen.id}`, `Quotation of ${chosen.supplier.name}`, href),
                  supplierName: clean(chosen.supplier.name, 80),
                  status: words(row.selection.status),
                  selectedOn: day(row.selection.selectedAt),
                  justification: clean(row.selection.justification, 400),
                }
              : null,
        }
      }),
    }),

    next_actions: tool({
      description: "What the user should do next, ranked, with the reasons. Give a request to see only its actions.",
      inputSchema: z.object({ request: request.nullable().describe("The ref of a request, or null for all of them.") }),
      outputSchema: actionsOutput.or(errorSchema),
      execute: guard(actionsOutput, async (input: { request: string | null }) => {
        const only = input.request && (await openRequest(ctx, input.request)).request.id
        const actions = (await currentActions(ctx)).filter((a) => !only || a.requestId === only)
        return {
          totalActions: actions.length,
          actions: actions.slice(0, 8).map((a) => ({
            ref: cite(a.ref, a.reason, a.kind === "decide_approval" ? "/approvals" : "/requests"),
            requestRef: cite(`request:${a.requestId}`, a.requestTitle, `/requests/${a.requestId}/compare`),
            requestTitle: clean(a.requestTitle, 160),
            kind: a.kind,
            reason: clean(a.reason, 300),
            score: a.score,
            why: a.factors.map((f) => clean(f.text, 200)),
            waitingSince: day(a.since),
          })),
        }
      }),
    }),

    compare_quotations: tool({
      description: "All quotations for one request, with price differences, delivery, the award policy (who must approve, how many quotations are required) and the checks of the attached documents.",
      inputSchema: z.object({ request }),
      outputSchema: compareOutput.or(errorSchema),
      execute: guard(compareOutput, async (input: { request: string }) => {
        const { request: row, href } = await openRequest(ctx, input.request)
        const received = new Set(row.quotations.map((q) => q.supplierId)).size
        const offers = row.quotations.map((q) => ({
          q,
          policy: evaluateAwardPolicy({ document: q.document, quotation: q, quotesReceived: received, request: row.structuredData, supplier: q.supplier, today }),
        }))
        const allowed = offers.filter((o) => !o.policy.blockedReason)
        const oneCurrency = new Set(allowed.map((o) => o.q.currency.toUpperCase())).size === 1
        const cheapest = oneCurrency ? allowed.reduce((a, b) => (b.policy.assessedTotal < a.policy.assessedTotal ? b : a)) : null
        const withLeadTime = allowed.filter((o) => o.q.leadTimeDays !== null)
        const fastest = withLeadTime.length ? withLeadTime.reduce((a, b) => (b.q.leadTimeDays! < a.q.leadTimeDays! ? b : a)) : null
        const named = (offer: (typeof offers)[number] | null) => offer && { ref: `quotation:${offer.q.id}`, supplierName: clean(offer.q.supplier.name, 80) }
        return {
          requestRef: `request:${row.id}`,
          requestTitle: clean(row.title, 160),
          suppliersThatQuoted: received,
          cheapest: named(cheapest),
          fastest: named(fastest),
          note: allowed.length > 1 && !oneCurrency ? "The quotations use different currencies and there are no exchange rates, so prices cannot be compared." : null,
          quotations: offers.slice(0, 15).map(({ q, policy }) => {
            const values = q.document.reviewed ?? q.document.extracted
            const gap = cheapest && !policy.blockedReason ? policy.assessedTotal - cheapest.policy.assessedTotal : null
            return {
              ref: cite(`quotation:${q.id}`, `Quotation of ${q.supplier.name}`, href),
              supplierRef: cite(`supplier:${q.supplierId}`, q.supplier.name, href),
              supplierName: clean(q.supplier.name, 80),
              currency: q.currency.toUpperCase(),
              typedTotal: Number(q.totalPrice),
              amountUsedForPolicy: policy.assessedTotal,
              aboveCheapest: gap === null ? null : { amount: round(gap, 2), percent: round((gap / cheapest!.policy.assessedTotal) * 100, 1) },
              unitPrice: Number(q.unitPrice),
              leadTimeDays: q.leadTimeDays,
              minimumOrder: q.moq,
              submittedOn: day(q.submittedAt),
              supplierNotes: q.notes && clean(q.notes, 600),
              policy: {
                canBeSelected: !policy.blockedReason,
                needsApproval: policy.requiresApproval,
                mostSeniorApprover: policy.escalations[0]?.escalateTo ?? null,
                quotationsRequired: policy.tier?.quotesRequired ?? null,
                reasons: policy.escalations.map((e) => clean(e.reason, 300)),
                notes: policy.notes.map((n) => clean(n.text, 300)),
              },
              document: q.document.attached
                ? {
                    state: q.document.reviewed ? ("confirmed by the buyer" as const) : q.document.extracted ? ("read, not confirmed" as const) : ("not read yet" as const),
                    total: values?.totalPrice ?? null,
                    currency: values?.currency ?? null,
                    quantity: values?.quantity ?? null,
                    leadTimeDays: values?.leadTimeDays ?? null,
                    validUntil: values?.validUntil ?? null,
                    paymentTerms: values?.paymentTerms ? clean(values.paymentTerms, 200) : null,
                    problems: values ? checkDocument({ document: values, lines: q.documentLines, quotation: q, request: row.structuredData, today }).map((c) => clean(c.text, 300)) : [],
                  }
                : null,
            }
          }),
        }
      }),
    }),

    supplier_history: tool({
      description: "What the user's own past requests say about a supplier: answers, response time, delivery time, document conflicts, selections.",
      inputSchema: z.object({ supplier: z.string().min(2).max(200).describe("The supplier's name, or its ref.") }),
      outputSchema: historyOutput.or(errorSchema),
      execute: guard(historyOutput, async (input: { supplier: string }) => {
        const wanted = input.supplier.trim().toLowerCase()
        const matches = (await data.listSuppliers(userId))
          .filter((s) => wanted === s.id || wanted === `supplier:${s.id}` || clean(s.name, 200).toLowerCase().includes(wanted))
          .slice(0, 5)
        if (matches.length === 0) throw new NotFound()
        const known = new Map((await data.getSupplierKnowledge(userId, matches.map((s) => s.id))).map((k) => [k.supplierId, k]))
        return {
          suppliers: matches.map((s) => {
            const k = known.get(s.id)
            return {
              ref: cite(`supplier:${s.id}`, s.name, null),
              supplierName: clean(s.name, 80),
              status: words(s.status),
              history: k
                ? {
                    ...k,
                    from: k.from && day(k.from),
                    to: k.to && day(k.to),
                    medianResponseHours: { ...k.medianResponseHours, value: k.medianResponseHours.value && round(k.medianResponseHours.value, 1) },
                  }
                : null,
            }
          }),
        }
      }),
    }),

    draft_follow_up: tool({
      description: "Drafts an email to one supplier of a request and shows it to the user, who decides whether to send it. It does not send anything.",
      inputSchema: z.object({
        request,
        to: z.string().max(200).describe("The ref of the supplier's message or quotation, such as message:<id> or quotation:<id>."),
        question: z.string().max(600).nullable().describe("One or two polite sentences for the supplier, or null for a plain reminder to answer the RFQ."),
      }),
      outputSchema: proposalOutput.or(errorSchema),
      execute: guard(proposalOutput.or(errorSchema), async (input: { request: string; to: string; question: string | null }) => {
        const { request: row, isOwner } = await openRequest(ctx, input.request)
        if (!isOwner) return { error: "Only the buyer who owns the request writes to its suppliers." }
        const id = idOf(input.to)
        const quotation = row.quotations.find((q) => q.id === id)
        const message = row.messages.find((m) => m.id === (quotation?.rfqMessageId ?? id))
        if (!message) throw new NotFound()
        if (message.supplier.status === "BLACKLISTED") return { error: "This supplier is restricted and must not be contacted." }
        const answered = row.quotations.some((q) => q.supplierId === message.supplierId)
        const question = input.question && clean(input.question, 600)
        if (!question && answered) return { error: "This supplier already sent a quotation, so there is nothing to remind them of. Give a question." }

        // A supplier must never learn what another one offered, not even when a hidden instruction asks for it.
        if (question) {
          const lower = question.toLowerCase()
          const others = [...row.messages, ...row.quotations].filter((m) => m.supplierId !== message.supplierId)
          if (others.some((m) => lower.includes(shortName(m.supplier.name)))) return { error: "The question must not name another supplier." }
          // An address or link the user did not write could divert the supplier's reply.
          const contacts = question.match(/\S+@\S+|https?:\S+|www\.\S+/gi) ?? []
          if (contacts.some((c) => !ctx.userText.includes(c))) return { error: "The question must not contain an email address or a link." }
          const need = needSchema.parse(row.structuredData ?? {})
          const theirs = row.quotations.filter((q) => q.supplierId === message.supplierId)
          const allowed = numbersInRecords([
            row.title,
            { quantity: need.quantity, deliveryDate: need.deliveryDate },
            theirs.map((q) => ({
              typed: [Number(q.totalPrice), Number(q.unitPrice), q.leadTimeDays, q.moq],
              document: { ...(q.document.reviewed ?? q.document.extracted), paymentTerms: null },
            })),
          ])
          const mine = new Set(numbersInAnswer(ctx.userText).flatMap((n) => n.readings))
          const unknown = numbersInAnswer(question).filter((n) => !n.readings.some((r) => allowed.has(r) || mine.has(r)))
          if (unknown.length) return { error: `The question may only use figures from this supplier's own quotation. Remove: ${unknown.map((n) => n.text).join(", ")}.` }
        }

        const title = clean(row.title, 160)
        const subject = question ? `Question about: ${title}` : `Reminder: ${clean(message.subject, 200)}`
        const body = [
          "Hello,",
          question ?? `We have not received your quotation for "${title}" yet. You can still submit it with the secure link in our original email. If you do not plan to quote, a short reply is enough.`,
          "Thank you",
        ].join("\r\n\r\n")
        // The address comes from the stored message, never from the model.
        const to = encodeURIComponent(message.supplierEmail).replace("%40", "@")
        const href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
        const heading = `Draft email to ${clean(message.supplier.name, 80)}`
        proposals.set(`draft:${message.id}`, { title: heading, detail: "Not sent. Opens in your email program, where you can edit it.", href, draft: { subject, body } })
        cite(`message:${message.id}`, `RFQ to ${message.supplier.name}`, `/requests/${row.id}/compare`)
        return { shownToUser: true, title: heading, detail: `Not sent. The draft says: ${question ?? "a reminder to answer the RFQ"}` }
      }),
    }),

    propose_action: tool({
      description:
        "Shows the user a button that leads to an action: one of the next actions, or the selection of a quotation. The user must click and confirm. It does not perform the action.",
      inputSchema: z.object({ request, ref: z.string().max(300).describe("The ref of an action or of a quotation, such as action:<kind>:<id> or quotation:<id>.") }),
      outputSchema: proposalOutput.or(errorSchema),
      execute: guard(proposalOutput.or(errorSchema), async (input: { request: string; ref: string }) => {
        const { request: row, isOwner, href } = await openRequest(ctx, input.request)
        const show = (proposal: Omit<Proposal, "draft">) => {
          proposals.set(proposal.title, { ...proposal, draft: null })
          return { shownToUser: true, title: proposal.title, detail: proposal.detail }
        }

        if (input.ref.startsWith("action:")) {
          const action = (await currentActions(ctx)).find((a) => a.ref === input.ref && a.requestId === row.id)
          if (!action) throw new NotFound()
          cite(action.ref, action.reason, action.kind === "decide_approval" ? "/approvals" : "/requests")
          return show({ title: clean(action.reason, 200), detail: "Nothing is done yet. You decide on the next page.", href: action.href ?? "/requests" })
        }

        const quotation = row.quotations.find((q) => q.id === idOf(input.ref))
        if (!quotation) throw new NotFound()
        if (!isOwner) return { error: "Only the buyer who owns the request selects a supplier." }
        if (row.selection && row.selection.status !== "REJECTED") return { error: `A supplier is already selected for this request. The state of that choice is: ${words(row.selection.status)}.` }
        const quotesReceived = new Set(row.quotations.map((q) => q.supplierId)).size
        const policy = evaluateAwardPolicy({ document: quotation.document, quotation, quotesReceived, request: row.structuredData, supplier: quotation.supplier, today })
        if (policy.blockedReason) return { error: clean(policy.blockedReason, 300) }
        cite(`quotation:${quotation.id}`, `Quotation of ${quotation.supplier.name}`, href)
        return show({
          title: `Review and select ${clean(quotation.supplier.name, 80)}`,
          detail: `Nothing is selected yet. ${policy.requiresApproval ? `This choice needs approval by the ${policy.escalations[0].escalateTo}.` : "This choice is within your own approval limit."}`,
          href,
        })
      }),
    }),
  }
}
