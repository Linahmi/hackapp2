/**
 * The one door to app/api. Every route is wrapped in userRoute or publicRoute, which check, in this order:
 * the caller's site, the size of the body, the session and the limit. lib/route-guard.test.ts fails when a route is not wrapped.
 * Whether this user may see this record is still decided in the route: only it knows the record.
 */
import { secondsToWait, type LimitName } from "@/db/queries/rate-limits";
import { auth } from "@/lib/auth";

export type Session = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;

/** No request needs more: files go straight to storage. Field sizes are checked in each route. */
const MAX_BODY_BYTES = 1024 * 1024;

const fail = (error: string, status: number, headers?: HeadersInit) =>
  // The sign-in page shows `message`, all others show `error`.
  Response.json({ error, message: error }, { status, headers });

/** Vercel overwrites this header, so a visitor cannot choose it there. Another host must do the same. */
export function clientAddress(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip");
}

/** A page of another site can make a browser send a request with the user's cookie. Browsers say where it came from. */
function isCrossSite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  // Neither header: not a browser, so there is no cookie of a victim to abuse.
  if (!origin) return false;
  const host = request.headers.get("host") ?? new URL(request.url).host;
  return !URL.canParse(origin) || new URL(origin).host !== host;
}

/** Reads the body up to the limit, because its announced length may be missing or false. Null when it is too large. */
async function withReadBody(request: Request) {
  if (!request.body) return request;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  const { headers, method, signal, url } = request;
  return new Request(url, { body: new Blob(chunks), headers, method, signal });
}

/** The refusal when `who` is over the limit, otherwise null. */
export async function overLimit(name: LimitName, who: string | null) {
  // Callers without an address share one allowance.
  const seconds = await secondsToWait(name, who ?? "unknown");
  return seconds ? fail("Too many requests. Please try again later.", 429, { "Retry-After": String(seconds) }) : null;
}

/** Cross-site and size checks, for every route. */
async function admit(request: Request) {
  if (request.method === "GET" || request.method === "HEAD") return request;
  if (isCrossSite(request)) return fail("This request came from another site.", 403);
  return (await withReadBody(request)) ?? fail("The request is too large.", 413);
}

/** Only for signed-in users. The limit counts per account. */
export function userRoute<Context extends unknown[]>(
  handler: (request: Request, session: Session, ...context: Context) => Promise<Response>,
  limit?: LimitName,
) {
  return async (request: Request, ...context: Context): Promise<Response> => {
    const admitted = await admit(request);
    if (admitted instanceof Response) return admitted;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return fail("Sign in to continue.", 401);
    return (limit && (await overLimit(limit, session.user.id))) || handler(admitted, session, ...context);
  };
}

/** Open to everybody: the route must check its own proof, such as a supplier's token. The limit counts per address. */
export function publicRoute(handler: (request: Request) => Promise<Response>, limit?: LimitName) {
  return async (request: Request): Promise<Response> => {
    const admitted = await admit(request);
    if (admitted instanceof Response) return admitted;
    return (limit && (await overLimit(limit, clientAddress(request)))) || handler(admitted);
  };
}
