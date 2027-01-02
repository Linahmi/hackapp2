import { handleChatStream } from "@mastra/ai-sdk";
import { createUIMessageStreamResponse, tool, type UIMessage } from "ai";
import { z } from "zod";

import { mastra } from "@/mastra";
import { userRoute } from "@/lib/route-guard";
import { getChatResourceId } from "@/lib/chat-resource";

const addProviderTool = tool({
  description:
    "Emit a recommended provider card to display to the user. Call this once per provider you want to surface (6 at most). Call these before the final prose summary so cards appear first.",
  inputSchema: z.object({
    name: z.string().describe("Company name"),
    url: z.string().describe("Company website URL"),
    score: z.number().min(1).max(100).describe("Relevance score 1-100"),
    reasoning: z
      .string()
      .describe("1-2 sentence justification for this provider"),
  }),
  // Server-side no-op execute so Mastra returns a tool-result and the agent
  // continues to the next step (where it writes the prose summary). Without
  // an execute the call would be treated as a client-tool and the agent would
  // halt waiting for a client-side result.
  execute: async (input) => ({ ok: true, provider: input }),
});

/** Only these fields are passed on. The agent takes many more, such as its instructions and model settings. */
const bodySchema = z.object({
  id: z.string().min(1).max(100),
  messages: z.array(z.looseObject({ role: z.enum(["user", "assistant"]) })).max(200),
});

export const POST = userRoute(async (req, session) => {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response("Missing id or messages", { status: 400 });
  const threadId = parsed.data.id;

  const resourceId = getChatResourceId(session.user.id);

  const stream = await handleChatStream({
    mastra,
    agentId: "procurement-agent",
    version: "v6",
    params: {
      messages: parsed.data.messages as unknown as UIMessage[],
      instructions: `You are Procora, an AI procurement decision assistant.

Workflow for every user query:
1. Call "supplier-search" 2-3 times with different angles (product, geography, company type) to gather real candidates.
2. Call "addProvider" once per candidate the search results support, 6 at most, with name, url, score (1-100), and a 1-2 sentence reasoning. Do this before writing prose.
3. After emitting the providers, write a short plain-text summary of 2-4 sentences explaining HOW you made the selection and WHAT the main criteria were (e.g. geography, product fit, company size, certifications, price signals). Do NOT describe or list the individual providers in this summary - the cards already cover that. No headings, no bullets, no provider names.

Never fabricate suppliers or URLs. Ground every provider in a real search result. If fewer than 6 fit, show fewer; if none fit, show none and say so. Never add a weak match to fill the list.`,
      memory: {
        thread: threadId,
        resource: resourceId,
      },
      toolsets: {
        extra: {
          // The tool types of `ai` and Mastra differ, the tool itself works.
          addProvider: addProviderTool as never,
        },
      },
      maxSteps: 10,
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return createUIMessageStreamResponse({ stream: stream as any });
}, "chat");
