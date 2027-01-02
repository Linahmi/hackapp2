import { beforeEach, expect, test } from "bun:test"

const required = {
  DATABASE_URL: "postgresql://localhost/test",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
  EXA_API_KEY: "exa",
  GOOGLE_GENERATIVE_AI_API_KEY: "gemini",
}
const names = [
  ...Object.keys(required),
  "VERCEL_ENV",
  "PREVIEW_DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "NEXT_PUBLIC_APP_URL",
  "MAILGUN_API_KEY",
  "MAILGUN_DOMAIN",
  "MAILGUN_FROM",
  "MAILGUN_REGION",
  "MAILGUN_WEBHOOK_SIGNING_KEY",
  "MAILGUN_API_BASE",
  "STORAGE_ENDPOINT",
  "STORAGE_REGION",
  "STORAGE_ACCESS_KEY_ID",
  "STORAGE_SECRET_ACCESS_KEY",
  "STORAGE_BUCKET",
  "STORAGE_PUBLIC_URL",
]

// env.ts reads the settings when it is first imported, so each load needs a fresh copy.
let copy = 0
async function load(settings: Record<string, string> = {}) {
  Object.assign(process.env, settings)
  return ((await import(`./env.ts?${copy++}`)) as typeof import("./env")).env
}

beforeEach(() => {
  for (const name of names) delete process.env[name]
  Object.assign(process.env, required)
})

test("starts with only the required settings", async () => {
  const env = await load()
  expect(env).toMatchObject(required)
  expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000")
  expect(env.MAILGUN_API_KEY).toBeUndefined()
  expect(env.STORAGE_BUCKET).toBeUndefined()
})

test("refuses to start when a required setting is missing or empty", async () => {
  for (const name of Object.keys(required)) {
    Object.assign(process.env, required)
    delete process.env[name]
    await expect(load()).rejects.toThrow(name)
    await expect(load({ [name]: "" })).rejects.toThrow(name)
  }
})

test("Mailgun settings are trimmed, and empty ones count as unset", async () => {
  const env = await load({ MAILGUN_API_KEY: " key ", MAILGUN_REGION: " EU ", MAILGUN_FROM: "  ", MAILGUN_API_BASE: "" })
  expect(env.MAILGUN_API_KEY).toBe("key")
  expect(env.MAILGUN_REGION).toBe("eu")
  expect(env.MAILGUN_FROM).toBeUndefined()
  expect(env.MAILGUN_API_BASE).toBeUndefined()
})

test("refuses malformed optional settings", async () => {
  await expect(load({ MAILGUN_REGION: "asia" })).rejects.toThrow("MAILGUN_REGION")
  delete process.env.MAILGUN_REGION
  // Unlike the Mailgun ones, these must be left out rather than left empty.
  for (const name of ["BETTER_AUTH_URL", "NEXT_PUBLIC_APP_URL", "STORAGE_ENDPOINT", "STORAGE_PUBLIC_URL"]) {
    await expect(load({ [name]: "" })).rejects.toThrow(name)
    delete process.env[name]
  }
})

test("a preview never gets the live database or the right to send email", async () => {
  const live = { DATABASE_URL: "postgresql://live/db", MAILGUN_API_KEY: "key", MAILGUN_DOMAIN: "mg.test" }
  const preview = await load({ ...live, VERCEL_ENV: "preview" })
  expect(new URL(preview.DATABASE_URL).hostname).toEndWith(".invalid")
  expect(preview.MAILGUN_API_KEY).toBeUndefined()
  expect((await load({ PREVIEW_DATABASE_URL: "postgresql://preview/db" })).DATABASE_URL).toBe("postgresql://preview/db")
  expect(await load({ VERCEL_ENV: "production" })).toMatchObject({ DATABASE_URL: live.DATABASE_URL, MAILGUN_API_KEY: "key" })
})

test("production refuses a missing, public or short sign-in secret", async () => {
  const before = process.env.NODE_ENV
  Object.assign(process.env, { NODE_ENV: "production" })
  try {
    await expect(load()).rejects.toThrow("BETTER_AUTH_SECRET")
    for (const secret of ["development-secret-change-me", "short"]) {
      await expect(load({ BETTER_AUTH_SECRET: secret })).rejects.toThrow("BETTER_AUTH_SECRET")
    }
    expect((await load({ BETTER_AUTH_SECRET: "x".repeat(32) })).BETTER_AUTH_SECRET).toHaveLength(32)
  } finally {
    Object.assign(process.env, { NODE_ENV: before })
  }
})
