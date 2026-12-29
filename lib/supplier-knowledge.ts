/**
 * What this buyer's own records say about a supplier. Shared contract of Phase 3.
 * Descriptive only: every figure carries the number of records behind it, and there is no score.
 * Pure: no database, no network, no LLM. Safe to import from client components.
 */

import type { MessageStatus } from "@/db/procurement-schema"
import { checkDocument, type DocumentValues } from "./quotation-checks"

/** `value` is null when `n` is 0: no history is not the same as average history. */
export type Observation<T> = { value: T | null; n: number }

export type SupplierKnowledge = {
  supplierId: string
  name: string
  /** Period the records cover. Null without records. */
  from: Date | null
  to: Date | null
  rfqsSent: number
  rfqsAnswered: number
  medianResponseHours: Observation<number>
  /** Offers whose document disagreed with what the supplier typed, of the offers with a confirmed document. */
  documentConflicts: Observation<number>
  medianLeadTimeDays: Observation<number>
  /** How many of those lead times come from a document the buyer confirmed. The others were typed by the supplier. */
  leadTimesFromDocuments?: number
  timesSelected: number
}

/** One RFQ message to a supplier, with the quotation it led to. */
export type SupplierRecord = {
  supplierId: string
  name: string
  sentAt: Date | null
  status: MessageStatus
  quotation: {
    currency: string
    leadTimeDays: number | null
    moq: number | null
    submittedAt: Date
    totalPrice: string
    unitPrice: string
    /** Document values the buyer confirmed. What the model read is never passed in. */
    reviewed: DocumentValues | null
    /** Chosen by the buyer, and not rejected or replaced since. */
    selected: boolean
  } | null
}

const HOUR_MS = 60 * 60 * 1000

function median(values: number[]): Observation<number> {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length / 2
  return {
    value: sorted.length ? (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2 : null,
    n: sorted.length,
  }
}

/** Summarises the records of one supplier. Null when no RFQ reached them. */
export function summariseSupplier(records: SupplierRecord[]): SupplierKnowledge | null {
  // An RFQ that bounced says nothing about the supplier, unless they answered it anyway.
  const sent = records.filter((r) => r.quotation || (r.sentAt && r.status !== "BOUNCED" && r.status !== "FAILED"))
  if (sent.length === 0) return null

  const quotations = sent.flatMap((r) => (r.quotation ? [{ ...r.quotation, sentAt: r.sentAt }] : []))
  const times = sent.flatMap((r) => [r.sentAt, r.quotation?.submittedAt]).flatMap((date) => (date ? [date.getTime()] : []))
  const confirmed = quotations.flatMap((quotation) => (quotation.reviewed ? [{ quotation, reviewed: quotation.reviewed }] : []))
  // Without quantity, validity and RFQ, only the comparison with the typed figures is left.
  const conflicts = confirmed.filter(
    ({ quotation, reviewed }) =>
      checkDocument({ document: { ...reviewed, quantity: null, validUntil: null }, quotation, request: null }).length > 0,
  ).length

  return {
    supplierId: sent[0].supplierId,
    name: sent[0].name,
    from: new Date(Math.min(...times)),
    to: new Date(Math.max(...times)),
    rfqsSent: sent.length,
    rfqsAnswered: quotations.length,
    medianResponseHours: median(
      quotations.flatMap(({ sentAt, submittedAt }) =>
        sentAt && submittedAt >= sentAt ? [(submittedAt.getTime() - sentAt.getTime()) / HOUR_MS] : [],
      ),
    ),
    documentConflicts: { value: confirmed.length ? conflicts : null, n: confirmed.length },
    medianLeadTimeDays: median(quotations.flatMap((q) => q.reviewed?.leadTimeDays ?? q.leadTimeDays ?? [])),
    leadTimesFromDocuments: confirmed.filter(({ reviewed }) => reviewed.leadTimeDays !== null).length,
    timesSelected: quotations.filter((q) => q.selected).length,
  }
}

/** Below this many answers the text says that the history is short. */
const FEW_ANSWERS = 5

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`
const rounded = (n: number) => Math.round(n * 10) / 10
const hoursText = (hours: number) =>
  hours < 1 ? "under an hour" : hours < 48 ? count(Math.round(hours), "hour") : count(rounded(hours / 24), "day")

/** The history in plain sentences, each with its number of records. */
export function describeSupplier(knowledge: Omit<SupplierKnowledge, "from" | "to">): string[] {
  const { documentConflicts, medianLeadTimeDays: lead, medianResponseHours: response, rfqsAnswered, rfqsSent, timesSelected } = knowledge
  const fromDocuments = knowledge.leadTimesFromDocuments ?? 0
  const source = fromDocuments === 0 ? "typed by the supplier" : fromDocuments === lead.n ? "from confirmed documents" : `${fromDocuments} from confirmed documents, the rest typed by the supplier`
  return [
    `Answered ${rfqsAnswered} of ${rfqsSent} RFQs so far.`,
    ...(response.value === null ? [] : [`${response.n === 1 ? "Answer time" : "Median answer time"}: ${hoursText(response.value)} (${count(response.n, "answer")}).`]),
    ...(lead.value === null ? [] : [`${lead.n === 1 ? "Lead time" : "Median lead time"}: ${count(rounded(lead.value), "day")} (${count(lead.n, "offer")}, ${source}).`]),
    documentConflicts.value === null
      ? "No confirmed documents yet."
      : `${documentConflicts.value} of ${count(documentConflicts.n, "confirmed document")} differed from what the supplier typed.`,
    `Selected ${count(timesSelected, "time")}.`,
    ...(rfqsAnswered < FEW_ANSWERS ? ["This history is too short to show a pattern."] : []),
  ]
}
