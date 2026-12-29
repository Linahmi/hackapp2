/**
 * Business events: facts that just became true and may need a decision.
 * Shared contract of Phase 3. Detection is pure: no database, no network, no LLM.
 */

export type BusinessEventKind =
  | "quotation_received"
  | "document_conflict"
  | "document_incomplete"
  | "offer_expiring"
  | "delivery_at_risk"
  | "supplier_silent"
  | "response_link_expiring"
  | "approval_waiting"
  | "quotes_missing"
  | "duplicate_need"

/** One checkable fact. `path` names the stored value it came from, such as "quotation:q1.totalPrice". */
export type Fact = { path: string; value: string | number | null; text: string }

export type BusinessEvent = {
  /** Changes only when the situation behind the event changes. */
  key: string
  kind: BusinessEventKind
  requestId: string
  subject: { type: "approval" | "message" | "quotation" | "request"; id: string }
  occurredAt: Date
  facts: Fact[]
}
