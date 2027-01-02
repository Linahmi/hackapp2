import { after } from "next/server";

import { submitSupplierQuotation } from "@/lib/procurement-quotations";
import { clientAddress, publicRoute } from "@/lib/route-guard";

import { readSubmittedDocument } from "../read-document";

/** The document is read after the response: two models may each take 60 seconds, plus the file download. */
export const maxDuration = 180;

/** Public: a supplier has no account. The proof is the token of their link, which works once. */
export const POST = publicRoute(async (request) => {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const result = await submitSupplierQuotation(
    body as never,
    {
      ipAddress: clientAddress(request),
      userAgent: request.headers.get("user-agent"),
    },
  );

  if (!result.ok) {
    return Response.json(
      {
        error: result.error,
        issues: "issues" in result ? result.issues : undefined,
      },
      { status: result.status },
    );
  }

  // A response link works once, so a supplier can start at most one paid read per RFQ.
  after(() => readSubmittedDocument(result.quotationId));

  return Response.json(result);
}, "supplier");
