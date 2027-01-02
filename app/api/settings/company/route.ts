import { z } from "zod";

import { userRoute } from "@/lib/route-guard";
import { AUDIT_EVENT_TYPES, getCompanySettings, logAuditEvent, upsertCompanySettings } from "@/db/queries";

const updateSchema = z
  .object({
    companyName: z.string().trim().max(200).nullable().optional(),
    senderName: z.string().trim().max(200).nullable().optional(),
    senderRole: z.string().trim().max(200).nullable().optional(),
    senderEmail: z.string().trim().email().nullable().optional(),
    logoUrl: z
      .string()
      .trim()
      .url()
      .refine((v) => v.startsWith("https://"), "Logo URL must use HTTPS")
      .nullable()
      .optional(),
    signature: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const GET = userRoute(async (request, session) => {
  const settings = await getCompanySettings(session.user.id);
  return Response.json(settings ?? {});
});

export const POST = userRoute(async (request, session) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request body", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const settings = await upsertCompanySettings(session.user.id, parsed.data);

  const updatedFields = Object.entries(parsed.data)
    .filter(([, v]) => v !== undefined)
    .map(([k]) => k);
  await logAuditEvent({
    type: AUDIT_EVENT_TYPES.COMPANY_SETTINGS_UPDATED,
    message: `Company settings updated by ${session.user.email ?? session.user.id}`,
    metadata: { fields: updatedFields, userId: session.user.id },
  });

  return Response.json(settings);
});
