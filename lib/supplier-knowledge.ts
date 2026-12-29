/**
 * What this buyer's own records say about a supplier. Shared contract of Phase 3.
 * Descriptive only: every figure carries the number of records behind it, and there is no score.
 */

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
  timesSelected: number
}
