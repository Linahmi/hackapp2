import { createHmac } from "crypto"
import { beforeEach, expect, mock, test } from "bun:test"

const env: { MAILGUN_WEBHOOK_SIGNING_KEY?: string } = {}
mock.module("./env", () => ({ env }))
const { verifyMailgunSignature } = await import("./mailgun")

const sign = (key: string) => ({
  timestamp: "1700000000",
  token: "webhook-token",
  signature: createHmac("sha256", key).update("1700000000webhook-token").digest("hex"),
})

beforeEach(() => {
  env.MAILGUN_WEBHOOK_SIGNING_KEY = "test-key"
})

test("accepts a webhook signed with our key", () => {
  expect(verifyMailgunSignature(sign("test-key"))).toBe(true)
})

test("refuses wrong, short and non-string signatures", () => {
  expect(verifyMailgunSignature(sign("other-key"))).toBe(false)
  for (const signature of ["", "abc", undefined, null, 1, {}]) {
    expect(verifyMailgunSignature({ ...sign("test-key"), signature: signature as string })).toBe(false)
  }
})

test("refuses every webhook when the signing key is unset", () => {
  delete env.MAILGUN_WEBHOOK_SIGNING_KEY
  expect(verifyMailgunSignature(sign("test-key"))).toBe(false)
  expect(verifyMailgunSignature(sign(""))).toBe(false)
})
