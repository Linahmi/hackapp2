# Status

As of 2026-12-29. Phase 2 is live on procora.ch. Phase 3 is on the branch `feat/phase-3` and is not deployed.

## Works, and how it was checked

| Feature | Evidence |
|---|---|
| RFQ email, supplier form, PDF upload, AI reading, buyer confirmation | Each used **once** on the live site on 2026-12-29, with one fictional PDF |
| Sending through Mailgun: endpoint per region, sign-in, errors | Automated tests against a local fake server |
| Delivery events: signature and status changes | Automated tests, and one real RFQ marked delivered and opened on the live site on 2026-12-29 |
| Award policy, document checks, selection in one transaction | Automated tests with a replaced database |
| Request and document access rules | Automated tests with a replaced database |
| Migrations match the schema files | `drizzle-kit check` and `generate`, run locally |

No committed test uses a real database, a browser, Mailgun, R2 or Gemini.

## Built but unproven

- **Reading real quotations.** Only fictional documents exist. Accuracy on real ones is unknown.
- **The copilot on hard questions.** See [Benchmarks](BENCHMARKS.md).
- **Reading documents in the background** after a supplier submits. Tested with a fake model, never on Vercel.
- **Approvals.** We have no record of a full approval on the live site.
- **Backup and restore.** Never tried.

## Known bugs

1. **Old and repeated webhooks are accepted.** Neither the age nor the reuse of a signature is checked. A repeat cannot move a status backwards, but it adds a duplicate audit entry.
2. **Uploaded files can change after reading.** A supplier's upload link works for 15 minutes, and the stored file hash is not checked again.
3. **Two selections at the same moment can both succeed.** No database constraint prevents it.

4. **Instructions hidden in a buyer's request are obeyed** when the request is read. The buyer sees the values before searching.
5. **A document can be read twice**, and paid twice, when the buyer opens it during the background reading.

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

## Phase 3 results

| Part | State |
|---|---|
| Next steps | Ten kinds of event in one ranked list, each with reasons traced to records. Can be dismissed |
| Documents | Read automatically after submission. Price lines are checked against the total |
| Supplier history | Shown on the compare page, from the buyer's own requests only |
| Supplier search | The filter no longer drops good suppliers, and shared directories are split per company |
| Copilot | Reads records, drafts emails and proposes actions. It cannot send, select or approve |
| Learning | An offline study only. No learned model is in the app |

Results, baselines and failures: [Benchmarks](BENCHMARKS.md).

**Checks on 2026-12-29:** 35 test files, type check, lint and production build. A one-off run used the production build in a browser with all migrations on an in-memory Postgres, fictional data and a scripted model: next steps, dismissing, link extension, comparison, document check, copilot answer and draft, and refusal of another user's request. Supplier search was not part of it.

## Phase 2 results

| Part | State |
|---|---|
| Next steps on the requests page | Five kinds of action, ranked by money, urgency and blocked work, each with its reasons |
| Approval on document totals | Limits use the highest of the typed, read and confirmed totals. An unconfirmed or unreadable document needs approval |
| Extraction scoring | Ready for real quotations. **No accuracy figure exists yet** |
| Delivery events | Message ids now match, malformed events are refused, and Mailgun retries after a database failure |
| Lint | Clean, and checked in CI |

**Checks on 2026-12-29:** 22 test files, type check, lint and production build. A one-off run applied all migrations to an in-memory Postgres and went through award, approval, rejection, next steps, link extension and a delivery event using the real routes, with sign-in and email replaced. That script is not in the repository.

**Ranking scenarios:** right first action in 11 of 12, against 7 of 12 for oldest first. The same AI agent wrote the rules and the expected orders, so this shows the rules do what was intended, not that they suit a buyer.

**Known limits**

- One large RFQ with several silent suppliers can still rank above a smaller approval. The list shows at most three silent suppliers per request and never cuts an approval.
- A lower total that the model misreads and the buyer confirms raises no alarm.
- The CSV and print exports show the typed total, not the amount used for the limits.
