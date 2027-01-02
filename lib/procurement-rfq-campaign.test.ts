import { expect, mock, test } from "bun:test";

let status = "SENDING";
const events: string[] = [];
const nothing = async () => {};
const send = mock(async (email: { html: string; text: string }) => ({ ok: true, mailgunMessageId: "m", email }));

mock.module("@/lib/env", () => ({ env: { BETTER_AUTH_URL: "https://app.test" } }));
mock.module("@/lib/mailgun", () => ({
  buildMailgunSender: () => "rfq@app.test",
  sendRfqEmail: send,
}));
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: { CAMPAIGN_SENDING: "sending", CAMPAIGN_SENT: "sent", CAMPAIGN_FAILED: "failed" },
  addMessagesToCampaign: async () => [{ id: "message", supplierId: "supplier" }],
  createCampaign: async () => ({ id: "campaign" }),
  createSupplierResponseToken: nothing,
  deriveCampaignStatus: async () => status,
  logAuditEvent: async (event: { type: string }) => void events.push(event.type),
  updateCampaignStatus: nothing,
  updateMessageStatus: nothing,
  updateRequestStatus: nothing,
}));
const { sendProcurementRfqCampaign } = await import("./procurement-rfq-campaign");

test.each([
  ["SENDING", "sent"], // queued, delivery not confirmed yet
  ["PARTIALLY_SENT", "sent"],
  ["SENT", "sent"],
  ["FAILED", "failed"],
])("campaign status %s is recorded as %s", async (campaignStatus, expected) => {
  status = campaignStatus;
  await sendProcurementRfqCampaign({
    buyer: {},
    messages: [{ body: "b", subject: "s", supplierEmail: "a@app.test", supplierId: "supplier" }],
    requestId: "request",
  });
  expect(events.at(-1)).toBe(expected);
  // The address comes from the settings, so a request with a false Host header cannot change it.
  expect(send.mock.lastCall![0].text).toContain("https://app.test/respond/");
});
