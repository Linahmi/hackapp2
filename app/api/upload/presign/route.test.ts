import { beforeEach, expect, mock, test } from "bun:test"

const goodToken = "valid-supplier-response-token"
const presign = mock(async () => ({ ok: true, uploadUrl: "https://up.test", fileUrl: "https://file.test" }))
mock.module("@/lib/storage", () => ({ presignAttachmentUpload: presign }))
mock.module("@/lib/procurement-quotations", () => ({
  validateSupplierResponseToken: async (token: string) =>
    token === goodToken ? { valid: true } : { valid: false, reason: "invalid" },
}))
mock.module("@/lib/auth", () => ({ auth: {} }))
const { POST } = await import("./route")

const post = (token?: string) =>
  POST(
    new Request("http://localhost/api/upload/presign", {
      method: "POST",
      body: JSON.stringify({ filename: "q.pdf", contentType: "application/pdf", sizeBytes: 10, token }),
    }),
  )

beforeEach(() => {
  presign.mockClear()
})

test("issues no upload link without a valid supplier token", async () => {
  expect((await post()).status).toBe(400)
  expect((await post("unknown-supplier-response-token")).status).toBe(403)
  expect(presign).not.toHaveBeenCalled()
})

test("issues an upload link for a valid supplier token", async () => {
  const response = await post(goodToken)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ uploadUrl: "https://up.test", fileUrl: "https://file.test" })
})
