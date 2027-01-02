import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";
import { clientAddress, overLimit, publicRoute } from "@/lib/route-guard";

const handlers = toNextJsHandler(auth);

/** Public: this is where a session starts. */
export const GET = publicRoute(handlers.GET);

export const POST = publicRoute(async (request) => {
  // Everything but signing out is limited, so a new way to sign in is limited too.
  if (!new URL(request.url).pathname.endsWith("/sign-out")) {
    // better-auth also reads form bodies. Refusing them keeps the email below from being missed.
    if (request.body && !request.headers.get("content-type")?.startsWith("application/json")) {
      return Response.json({ message: "Send JSON." }, { status: 415 });
    }
    const refusal = await overLimit("signIn", clientAddress(request));
    if (refusal) return refusal;

    const body = await request.clone().json().catch(() => null);
    if (typeof body?.email === "string") {
      const refusal = await overLimit("account", body.email.trim().toLowerCase());
      if (refusal) return refusal;
    }
  }
  return handlers.POST(request);
});
