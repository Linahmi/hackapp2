import { createHmac } from "node:crypto";

import { env } from "@/lib/env";

/** Only whoever has BETTER_AUTH_SECRET can make or check it. `purpose` keeps a hash made for one use from fitting another. */
export function keyedHash(purpose: string, text: string) {
  return createHmac("sha256", env.BETTER_AUTH_SECRET).update(`procora:${purpose}\0${text}`).digest("hex");
}
