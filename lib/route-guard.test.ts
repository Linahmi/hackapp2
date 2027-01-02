import { beforeEach, expect, mock, test } from "bun:test"
import { readFileSync } from "node:fs"
import ts from "typescript"

let user: string | null
let counts: Record<string, number>
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => user && { user: { id: user } } } } }))
// Two attempts per caller. The real count is tested on a real database in db/security.pg.test.ts.
mock.module("@/db/queries/rate-limits", () => ({
  secondsToWait: async (name: string, who: string) => ((counts[`${name}:${who}`] = (counts[`${name}:${who}`] ?? 0) + 1) > 2 ? 60 : 0),
}))
const { publicRoute, userRoute } = await import("./route-guard")

const handler = mock(async (request: Request) => Response.json(await request.text()))
const open = publicRoute(handler, "supplier")
const closed = userRoute(handler, "copilot")

const post = (headers: Record<string, string> = {}, body: BodyInit = "{}") =>
  new Request("https://procora.test/api/x", { method: "POST", body, headers: { host: "procora.test", ...headers } })

beforeEach(() => {
  user = "ana"
  counts = {}
  handler.mockClear()
})

// ── Every route has a guard ──

/** Routes that answer without a session, and the proof each one asks for instead. Adding one here is a decision. */
const PUBLIC = {
  "app/api/auth/[...all]/route.ts": "this is where a session starts",
  "app/api/quotations/submit/route.ts": "the supplier's token",
  "app/api/upload/presign/route.ts": "the supplier's token",
  "app/api/webhooks/mailgun/route.ts": "Mailgun's signature",
}
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
const SETTINGS = ["maxDuration"]

/** Which guard each exported method has. Anything this cannot recognise counts as unguarded. */
function guardsOf(source: string) {
  const guards: Record<string, string> = {}
  const file = ts.createSourceFile("route.ts", source, ts.ScriptTarget.Latest, true)
  const guardImport = file.statements.some(
    (s) => ts.isImportDeclaration(s) && (s.moduleSpecifier as ts.StringLiteral).text === "@/lib/route-guard",
  )
  for (const statement of file.statements) {
    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) guards[statement.getText()] = "unguarded"
    if (!ts.canHaveModifiers(statement) || !ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) continue
    if (!ts.isVariableStatement(statement)) {
      guards[statement.getText().slice(0, 60)] = "unguarded"
      continue
    }
    for (const { initializer, name } of statement.declarationList.declarations) {
      if (SETTINGS.includes(name.getText())) continue
      const guard = initializer && ts.isCallExpression(initializer) ? initializer.expression.getText() : ""
      guards[name.getText()] = guardImport && ["userRoute", "publicRoute"].includes(guard) ? guard : "unguarded"
    }
  }
  return guards
}

test("every route is guarded, and only the listed ones are public", () => {
  // Next.js accepts a route in any folder of app, not only in app/api.
  const files = [...new Bun.Glob("app/**/route.{ts,tsx,js,jsx,mjs}").scanSync(".")].map((f) => f.replaceAll("\\", "/"))
  expect(files.length).toBeGreaterThan(20)
  const open: string[] = []
  for (const file of files) {
    const guards = guardsOf(readFileSync(file, "utf8"))
    expect(Object.keys(guards).filter((name) => !METHODS.includes(name) || guards[name] === "unguarded").map((name) => `${file}: ${name}`)).toEqual([])
    expect(Object.keys(guards)).not.toHaveLength(0)
    if (Object.values(guards).includes("publicRoute")) open.push(file)
  }
  expect(open.sort()).toEqual(Object.keys(PUBLIC).sort())
})

test("there is no other way in: no server actions and no old-style API folder", () => {
  const sources = [...new Bun.Glob("{app,components,db,lib,mastra}/**/*.{ts,tsx}").scanSync(".")].filter((f) => !f.endsWith(".test.ts"))
  expect(sources.filter((f) => /^\s*["']use server["']/m.test(readFileSync(f, "utf8")))).toEqual([])
  expect([...new Bun.Glob("{pages,src/pages}/**/*").scanSync(".")]).toEqual([])
})

test("the check notices a route without a guard, however it is written", () => {
  const load = 'import { userRoute } from "@/lib/route-guard"\n'
  expect(guardsOf(`${load}export const GET = userRoute(async () => x)`)).toEqual({ GET: "userRoute" })
  for (const bad of [
    `${load}export async function GET() {}`,
    `${load}export const GET = async () => x`,
    `${load}export const GET = other(userRoute(x))`,
    `${load}const GET = async () => x; export { GET }`,
    `${load}export const { GET, POST } = toNextJsHandler(auth)`,
    'export * from "./other"',
    "const userRoute = (x) => x\nexport const GET = userRoute(x)",
  ]) expect(Object.values(guardsOf(bad))).toContain("unguarded")
})

// ── What the guard refuses ──

test("another site cannot make a signed-in browser send a request", async () => {
  for (const headers of [
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "same-site" },
    { origin: "https://evil.test" },
    { origin: "https://procora.test.evil.test" },
    { origin: "null" },
  ] as Record<string, string>[]) {
    expect((await closed(post(headers))).status).toBe(403)
    expect((await open(post(headers))).status).toBe(403)
  }
  expect(handler).not.toHaveBeenCalled()
  // Refused before they are counted, so another site cannot use up the victim's allowance either.
  expect(counts).toEqual({})
})

test("the app's own pages and callers that are not browsers still get through", async () => {
  for (const headers of [{ "sec-fetch-site": "same-origin" }, { origin: "https://procora.test" }, {}] as Record<string, string>[]) {
    counts = {}
    expect((await closed(post(headers))).status).toBe(200)
  }
})

test("a body over 1 MB is refused, even when its length is hidden or false", async () => {
  const stream = () => {
    let sent = 0
    return new ReadableStream({ pull: (c) => (sent++ < 100 ? c.enqueue(new Uint8Array(64 * 1024)) : c.close()) })
  }
  expect((await open(post({}, "x".repeat(1024 * 1024 + 1)))).status).toBe(413)
  const hidden = new Request("https://procora.test/", { method: "POST", body: stream(), headers: { "content-length": "2" }, duplex: "half" } as RequestInit)
  expect((await open(hidden)).status).toBe(413)
  expect(handler).not.toHaveBeenCalled()
  const text = "é".repeat(1000)
  expect(await (await open(post({}, text))).json()).toBe(text)
})

test("nobody gets past the limit, and one user cannot use up another's", async () => {
  expect((await closed(post())).status).toBe(200)
  expect((await closed(post())).status).toBe(200)
  const refused = await closed(post())
  expect(refused.status).toBe(429)
  expect(refused.headers.get("retry-after")).toBe("60")
  user = "ben"
  expect((await closed(post())).status).toBe(200)
  expect(handler).toHaveBeenCalledTimes(3)
})

test("public routes count per address, and callers without one share one allowance", async () => {
  const from = (address?: string) => open(post(address ? { "x-forwarded-for": address } : {}))
  for (const address of ["1.1.1.1", undefined]) {
    await from(address)
    await from(address)
    expect((await from(address)).status).toBe(429)
  }
  expect((await from("2.2.2.2")).status).toBe(200)
})

test("without a session nothing runs", async () => {
  user = null
  expect((await closed(post())).status).toBe(401)
  expect(handler).not.toHaveBeenCalled()
})
