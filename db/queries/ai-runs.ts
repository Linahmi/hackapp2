import { createHash } from "node:crypto";

import { after } from "next/server";

import type { AiTrace } from "@/lib/ai-trace";

import { db } from "../index";
import { aiRun, type NewAiRun } from "../procurement-schema";

type AiRunInput = Pick<NewAiRun, "id" | "task" | "userId" | "requestId" | "quotationId" | "promptVersion"> & {
  /** Only its SHA-256 is stored. */
  input: string | Uint8Array;
  trace: AiTrace;
};

/**
 * Stores one AI run after the response. Never throws and never delays the feature: without the table
 * or the database, the run is only missing. Does nothing when no model was called.
 */
export function recordAiRun({ input, trace, ...run }: AiRunInput): void {
  const { attempts, checks } = trace;
  const last = attempts.at(-1);
  if (!last) return;
  const sum = (key: "ms" | "inputTokens" | "outputTokens") => attempts.reduce((total, a) => total + a[key], 0);
  const failed = (error: unknown) => {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "unexpected error";
    console.error(`[ai-run] ${run.id} was not recorded: ${cause}`);
  };
  try {
    after(async () => {
      try {
        await db.insert(aiRun).values({
          ...run,
          inputHash: createHash("sha256").update(input).digest("hex"),
          model: last.error ? null : last.model,
          attempts,
          inputTokens: sum("inputTokens"),
          outputTokens: sum("outputTokens"),
          latencyMs: sum("ms"),
          checks,
          status: last.error ? "failed" : "ok",
        });
      } catch (error) {
        failed(error);
      }
    });
  } catch (error) {
    failed(error);
  }
}
