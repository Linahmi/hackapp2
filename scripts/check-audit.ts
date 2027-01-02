/**
 * Compares every audit event with its seal. Only reads. Needs DATABASE_URL and the BETTER_AUTH_SECRET that made the seals.
 * bun run scripts/check-audit.ts
 */
import { getAuditEventsAndSeals } from "@/db/queries/audit";
import { checkSeals } from "@/lib/audit-seal";

const { events, seals } = await getAuditEventsAndSeals();
const { before, problems, sealed } = checkSeals(events, seals);
for (const problem of problems) console.log(`PROBLEM  ${problem}`);
console.log(`${sealed} seals checked, ${problems.length} problems. ${before} older events have no seal and cannot be checked.`);
process.exit(problems.length ? 1 : 0);
