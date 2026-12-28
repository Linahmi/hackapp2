import { expect, mock, test } from "bun:test";

mock.module("./env", () => ({
  env: {
    STORAGE_ACCESS_KEY_ID: "id",
    STORAGE_SECRET_ACCESS_KEY: "secret",
    STORAGE_BUCKET: "bucket",
    STORAGE_ENDPOINT: "https://storage.test",
    STORAGE_PUBLIC_URL: "https://storage.test/bucket",
  },
}));
const { presignAttachmentUpload } = await import("./storage");

test("upload links do not carry a checksum, since the file is unknown when signing", async () => {
  const result = await presignAttachmentUpload("offer.pdf", "application/pdf", 10);
  if (!result.ok) throw new Error(result.error);
  expect(result.uploadUrl).toStartWith("https://storage.test/bucket/quotations/");
  expect(result.uploadUrl).toContain("X-Amz-Signature=");
  expect(result.uploadUrl.toLowerCase()).not.toContain("checksum");
});
