/** What one AI run leaves behind: names, counts and times. Never text from a prompt, record, document or answer. */
export type AiAttempt = { model: string; ms: number; error: string | null; inputTokens: number; outputTokens: number }
export type AiChecks = {
  /** Names of the fields the model answered and our code refused. */
  dropped?: string[]
  unverifiedNumbers?: number
  unknownRefs?: number
  abstained?: boolean
}
export type AiTrace = { attempts: AiAttempt[]; checks: AiChecks }
export const newTrace = (): AiTrace => ({ attempts: [], checks: {} })

type Tokens = { inputTokens?: number; outputTokens?: number }

/** Class and HTTP status only: a message can repeat what was sent to the model. */
function errorClass(error: unknown) {
  if (!(error instanceof Error)) return "unknown"
  // The SDK's own retries hide the error behind a RetryError.
  const { name, statusCode } = (("lastError" in error && error.lastError) || error) as { name?: string; statusCode?: number }
  return [name ?? "unknown", statusCode].filter(Boolean).join(" ")
}

/** Notes one attempt. The SDK's own retries are part of it. Pass `error` when it failed. */
export function addAttempt(trace: AiTrace, model: string, startedAt: number, usage?: Tokens, error?: unknown) {
  // An answer that does not fit the schema is still billed, and its error carries the tokens.
  const tokens = usage ?? (error as { usage?: Tokens } | undefined)?.usage
  trace.attempts.push({
    model,
    ms: Math.round(performance.now() - startedAt),
    error: error === undefined ? null : errorClass(error),
    inputTokens: tokens?.inputTokens ?? 0,
    outputTokens: tokens?.outputTokens ?? 0,
  })
}
