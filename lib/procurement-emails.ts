export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** `rows` are [label, value]. Every argument is plain text and is escaped here. */
export function buildQuotationReceivedHtml(input: {
  buyerName: string;
  requestTitle: string;
  rows: string[][];
  submittedBy: string;
  submittedRole: string | null;
}) {
  const buyerName = escapeHtml(input.buyerName);
  const htmlRows = input.rows
    .map(([label, val]) => `<tr><td style="padding:6px 12px 6px 0; color:#6b7280; font-size:13px; white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0; color:#111827; font-size:13px;">${escapeHtml(val)}</td></tr>`)
    .join("");

  return [
    `<div style="font-family:Arial,sans-serif; background:#f6f7f9; padding:32px;">`,
    `<div style="max-width:600px; margin:0 auto; background:#ffffff; border:1px solid #e5e7eb; border-radius:18px; padding:32px;">`,
    `<p style="margin:0 0 8px; font-size:13px; color:#6b7280; font-family:monospace; text-transform:uppercase; letter-spacing:0.08em;">Quotation received</p>`,
    `<h1 style="margin:0 0 24px; font-size:20px; font-weight:700; color:#111827; line-height:1.3;">${escapeHtml(input.requestTitle)}</h1>`,
    `<p style="margin:0 0 20px; font-size:15px; color:#374151; line-height:1.6;">Dear <strong>${escapeHtml(input.submittedBy)}</strong>${input.submittedRole ? ` <span style="color:#6b7280;">(${escapeHtml(input.submittedRole)})</span>` : ""},</p>`,
    `<p style="margin:0 0 24px; font-size:15px; color:#374151; line-height:1.6;">Your quotation has been successfully received by <strong>${buyerName}</strong>. Here is what we recorded:</p>`,
    `<table style="width:100%; border-collapse:collapse; margin-bottom:24px;">${htmlRows}</table>`,
    `<p style="margin:0 0 0; font-size:14px; color:#6b7280; line-height:1.6;">${buyerName} will review your offer and contact you if they have questions.</p>`,
    `<hr style="margin:28px 0; border:none; border-top:1px solid #e5e7eb;" />`,
    `<p style="margin:0; font-size:12px; color:#9ca3af;">Sent by Procora on behalf of ${buyerName}.</p>`,
    `</div></div>`,
  ].join("");
}
