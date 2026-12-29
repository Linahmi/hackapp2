# Status

As of 2026-12-29, before the phase 2 merge.

## Works, and how it was checked

| Feature | Evidence |
|---|---|
| RFQ email, supplier form, PDF upload, AI reading, buyer confirmation | Each used **once** on the live site on 2026-12-29, with one fictional PDF |
| Sending through Mailgun: endpoint per region, sign-in, errors | Automated tests against a local fake server |
| Delivery events: signature and status changes | Automated tests with a replaced database. **Never received a real event** |
| Award policy, document checks, selection in one transaction | Automated tests with a replaced database |
| Request and document access rules | Automated tests with a replaced database |
| Migrations match the schema files | `drizzle-kit check` and `generate`, run locally |

No automated test uses a real database, a browser, Mailgun, R2 or Gemini.

## Built but unproven

- **Delivery tracking.** The signing key is not set, so all events are refused and campaigns stay on `SENDING`. Setting the key is probably not enough, see bug 1.
- **Reading real quotations.** Only fictional documents exist. Accuracy on real ones is unknown.
- **Approvals.** We have no record of a full approval on the live site.
- **The CI migration job.** It has not run yet. It proves nothing until its first green run on GitHub.
- **Backup and restore.** Never tried.

## Known bugs

1. **Delivery events probably never match a message.** The app stores Mailgun's id with angle brackets and looks it up exactly; Mailgun's events carry it without. See [SETUP.md](SETUP.md#delivery-events). Found by reading the code and Mailgun's documentation, not seen live.
2. **Malformed webhooks cause a 500.** A body of `null`, or a signature without timestamp and token, crashes the route instead of returning 400 or 403. No data is changed.
3. **Old and repeated webhooks are accepted.** Neither the age nor the reuse of a signature is checked. A repeat cannot move a status backwards, but it adds a duplicate audit entry.
4. **Lost events.** If the database fails while an event is processed, the route still answers 200 and Mailgun does not retry.

## Known risks

| Risk | Why it matters |
|---|---|
| Previews use the live database and send real email | Testing a branch can change real records or email real suppliers |
| Nobody knows who owns the live Neon project | No restore, no plan change, and access could disappear |
| Sign-up is open and email addresses are not verified | Approvers are found by email, so someone could register an approver's address before they do |
| Any account can use supplier search and AI | The code sets no spending limit per user |
| A missing `BETTER_AUTH_SECRET` falls back to a value in the source code | It is set in Vercel today, but a new deployment would not be warned by `lib/env.ts` |
| `bun run db:seed` contains addresses of real companies | Sending its draft RFQ with Mailgun configured would email them |
| The live schema was never compared with the migration files | A difference would only show up as a runtime error |

## Missing

- Real quotations with labels, to measure extraction.
- An isolated preview environment.
- End-to-end tests.
- Lint in CI, planned once lint is clean.

## Phase 2 results

<!-- COORDINATOR: fill in after integration. -->

_Not filled in yet._
