import { expect, test } from "bun:test"

let copy = 0
async function headers(storage: Record<string, string> = {}) {
  for (const name of ["STORAGE_BUCKET", "STORAGE_ENDPOINT", "STORAGE_REGION"]) delete process.env[name]
  Object.assign(process.env, storage)
  const { default: config } = (await import(`../next.config.ts?${copy++}`)) as typeof import("../next.config")
  const [rule] = await config.headers!()
  expect(rule.source).toBe("/:path*")
  return Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]))
}
const sources = (policy: string, name: string) => policy.split("; ").find((rule) => rule.startsWith(`${name} `))!.split(" ").slice(1)

test("pages load nothing from unknown addresses, and no other site can frame them", async () => {
  const all = await headers()
  const policy = all["Content-Security-Policy"]
  expect(sources(policy, "connect-src")).toEqual(["'self'"])
  for (const wildcard of ["*", "https:", "http:", "'unsafe-eval'"]) expect(policy.split(/[; ]+/)).not.toContain(wildcard)
  expect(sources(policy, "img-src")).not.toContain("https://evil.test")
  expect(sources(policy, "frame-ancestors")).toEqual(["'none'"])
  expect(all["X-Frame-Options"]).toBe("DENY")
  expect(all["Referrer-Policy"]).toBe("same-origin")
})

test("suppliers can still upload to the configured storage, and only there", async () => {
  const r2 = await headers({ STORAGE_ENDPOINT: "https://acc.r2.cloudflarestorage.com/", STORAGE_BUCKET: "b" })
  expect(sources(r2["Content-Security-Policy"], "connect-src")).toEqual(["'self'", "https://acc.r2.cloudflarestorage.com"])
  const s3 = await headers({ STORAGE_BUCKET: "b", STORAGE_REGION: "eu-west-1" })
  expect(sources(s3["Content-Security-Policy"], "connect-src")).toEqual(["'self'", "https://b.s3.eu-west-1.amazonaws.com"])
})
