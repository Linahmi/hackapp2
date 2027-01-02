import { lt, sql } from "drizzle-orm";

import { keyedHash } from "@/lib/keyed-hash";

import { db } from "../index";
import { rateLimit } from "../procurement-schema";
import { isMissingTable } from "./errors";

/** Far above normal use, far below what a script can send. `email` counts campaigns of up to 20 emails. */
const LIMITS = {
  // Per signed-in user
  extract: { max: 300, minutes: 60 }, // the form asks again after each pause in typing
  search: { max: 30, minutes: 60 },
  companyDetails: { max: 100, minutes: 60 },
  chat: { max: 30, minutes: 60 },
  copilot: { max: 60, minutes: 60 },
  document: { max: 60, minutes: 60 },
  email: { max: 10, minutes: 60 },
  award: { max: 30, minutes: 60 }, // can email approvers
  approver: { max: 30, minutes: 60 }, // tells whether an email address has an account
  // Per network address
  signIn: { max: 30, minutes: 15 },
  supplier: { max: 30, minutes: 15 },
  // Per email address tried, so that many networks cannot share the guessing
  account: { max: 10, minutes: 15 },
  // Per supplier link
  upload: { max: 10, minutes: 60 },
};

export type LimitName = keyof typeof LIMITS;

let warned = false;

/**
 * Counts one attempt and returns 0 when it is allowed, otherwise the seconds until the next one is.
 * The count is one database statement, so attempts at the same moment on different servers all count.
 * A database failure refuses the attempt. Only a missing table, before migration 0006, lets it through.
 */
export async function secondsToWait(name: LimitName, who: string): Promise<number> {
  const { max, minutes } = LIMITS[name];
  // Hashed, so that the table holds no address or email.
  const key = `${name}:${keyedHash("limit", who)}`;
  const resetsAt = sql`now() + ${minutes} * interval '1 minute'`;
  const expired = sql`${rateLimit.resetsAt} <= now()`;
  try {
    const [row] = await db
      .insert(rateLimit)
      .values({ key, count: 1, resetsAt })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
          resetsAt: sql`case when ${expired} then ${resetsAt} else ${rateLimit.resetsAt} end`,
        },
      })
      .returning({ count: rateLimit.count, seconds: sql<number>`ceil(extract(epoch from ${rateLimit.resetsAt} - now()))::int` });
    // At the start of a count, old ones are removed, so the table stays small.
    if (row.count === 1) await db.delete(rateLimit).where(lt(rateLimit.resetsAt, sql`now()`));
    return row.count > max ? Math.max(1, row.seconds) : 0;
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    if (!warned) console.warn("[limits] Table rate_limit does not exist, so nothing is limited. Apply migration 0006.");
    warned = true;
    return 0;
  }
}
