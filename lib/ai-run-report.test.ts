import { expect, test } from "bun:test"

import { aiRunMarkdown, buildAiRunReport } from "./ai-run-report"
import { wilson } from "./quotation-scoring"

const attempt = (model: string, error: string | null, inputTokens = 0, outputTokens = 0) => ({ model, ms: 1, error, inputTokens, outputTokens })
const run = (latencyMs: number, attempts: ReturnType<typeof attempt>[], checks = {}, task = "document") => ({
  task, promptVersion: "v1", latencyMs, attempts, checks, status: attempts.at(-1)!.error ? "failed" : "ok",
})
const NEW = "gemini-3.1-flash-lite-preview"
const OLD = "gemini-2.5-flash-lite"

test("counts failures, fallbacks, time, tokens, cost and check failures per task", () => {
  const rows = [
    run(1000, [attempt(NEW, null, 1_000_000, 100_000)], { dropped: [] }),
    // A cut-off answer is billed, and the fallback is priced as its own model.
    run(4000, [attempt(NEW, "AI_NoObjectGeneratedError", 1_000_000, 0), attempt(OLD, null, 1_000_000, 100_000)], { dropped: ["currency"] }),
    run(9000, [attempt(NEW, "TimeoutError"), attempt(OLD, "TimeoutError")]),
    run(500, [attempt("other", null, 10, 10)], { unverifiedNumbers: 2, unknownRefs: 0, abstained: true }, "copilot"),
  ]
  const [copilot, document] = buildAiRunReport(rows)
  expect(document).toMatchObject({
    task: "document", promptVersions: ["v1"], failed: { k: 1, n: 3, interval: wilson(1, 3) }, fallback: { k: 2, n: 3 },
    medianMs: 4000, p95Ms: 9000, inputTokens: 3_000_000, outputTokens: 200_000, unpricedModels: [],
    // The failed run had no answer to check.
    checks: [{ key: "dropped", k: 1, n: 2 }],
  })
  expect(document.costUsd).toBeCloseTo(0.25 + 0.15 + 0.25 + 0.1 + 0.04)
  expect(copilot).toMatchObject({ costUsd: 0, unpricedModels: ["other"] })
  expect(copilot.checks.map((c) => [c.key, c.k])).toEqual([["unverifiedNumbers", 1], ["unknownRefs", 0], ["abstained", 1]])
  expect(aiRunMarkdown([copilot, document])).toContain("without other (price unknown)")
})

test("an empty export is reported, and a row with other column names is refused", () => {
  expect(aiRunMarkdown(buildAiRunReport([]))).toContain("No runs.")
  expect(() => buildAiRunReport([{ task: "document", latency_ms: 5 }])).toThrow()
})
