import { z } from "zod";

import { auth } from "@/lib/auth";
import { runCopilot } from "@/lib/copilot/agent";
import { copilotData } from "@/lib/copilot/data";

export const maxDuration = 60;
/** Shorter than maxDuration, so the user gets an answer instead of a dropped connection. */
const TIMEOUT_MS = 50_000;

const bodySchema = z.object({
  messages: z
    .array(
      z.discriminatedUnion("role", [
        z.object({ role: z.literal("user"), content: z.string().trim().min(1).max(2000) }),
        z.object({ role: z.literal("assistant"), content: z.string().trim().min(1).max(8000) }),
      ]),
    )
    .min(1)
    .max(12)
    .refine((messages) => messages.at(-1)?.role === "user", "The last message must be a question."),
});

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Nothing is stored: the browser sends the conversation, and records are read again for every question. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return fail("Sign in to continue.", 401);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Ask one question of up to 2,000 characters.", 400);

  try {
    const result = await runCopilot({
      abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      data: copilotData,
      messages: parsed.data.messages,
      userId: session.user.id,
    });
    return Response.json({
      abstained: result.abstained,
      answer: result.answer,
      proposals: result.proposals,
      sources: result.sources,
      tools: result.tools.map((t) => t.name),
      unverifiedNumbers: result.unverifiedNumbers,
    });
  } catch (error) {
    // Only the message: the full error repeats the records that were sent to the model.
    console.error("[copilot] failed", error instanceof Error ? error.message : error);
    return fail("The copilot could not answer. Try again in a moment.", 502);
  }
}
