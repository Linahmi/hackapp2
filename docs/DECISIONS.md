# Decisions

Short records of choices already in the code.

## 1. Supplier figures are never overwritten

- **Context:** a supplier types prices in a form and may attach a document that says something else.
- **Decision:** the submitted `quotation` figures are not edited by the buyer or by the model. Only its status changes.
- **Consequence:** what the supplier declared stays provable. A mistake cannot be corrected in place, and each RFQ message accepts only one quotation.

## 2. Document values are stored separately, with evidence

- **Context:** values read by a model can be wrong and need checking.
- **Decision:** `document_extraction` keeps what the model read, the quoted text and page for each value, the file hash, model and prompt version. The buyer's confirmed values go in a separate column. A value whose quote does not contain it is dropped.
- **Consequence:** three versions can be compared: typed, read and confirmed. There is one extraction per quotation, so a document is not read again when the model or prompt improves.

## 3. The extraction model has no tools

- **Context:** the document comes from an outside party and may contain hidden instructions.
- **Decision:** the call has no tools and must return a fixed structure. The prompt says to ignore instructions in the file.
- **Consequence:** a hostile file cannot trigger an action. It can still cause a wrong value, which is why the buyer confirms.

## 4. Award policy is code, not a model

- **Context:** approval limits must give the same answer every time and be explainable.
- **Decision:** `lib/procurement-policy.ts` is a pure function with no database, network or model call. Each escalation names its rule.
- **Consequence:** it can be tested and audited. Rules, limits and currencies change only with a code change, and categories are matched on words in free text.

## 5. Action feedback goes in `audit_event`

- **Context:** phase 2 records whether a buyer accepts or dismisses a suggested action.
- **Decision:** two new event types, `action_accepted` and `action_dismissed`, instead of a new table.
- **Consequence:** no migration on a live database that is hard to reach. Event types are plain text, so the database does not enforce them, and heavy reporting would need its own table.

## 6. One transaction per supplier selection

- **Context:** selecting a supplier changes the selection, all quotations, the approvals and the request.
- **Decision:** all of it is written in one `db.batch`, after the policy check. The Neon HTTP driver has no interactive transactions, but a batch is atomic.
- **Consequence:** no half-made selection. Reads happen before the batch, so two simultaneous selections are not prevented. Audit entries, notifications and emails come after it and can fail alone.

## 7. Live database from `db:push`, changes through migration files

- **Context:** the live tables were created with `db:push`, which leaves no history. Files in `drizzle/` were completed later.
- **Decision:** new databases use `db:migrate`. On the live one, each new file is applied by hand. CI applies all files to an empty database and checks that none is missing.
- **Consequence:** the files describe the full schema, but nothing proves the live database matches them. Recording the old migrations as applied would remove the manual step.

## 8. Synthetic and real quotations are scored separately

- **Context:** extraction quality can only be measured on real documents, which are confidential.
- **Decision:** fictional documents in `evals/quotations/synthetic/` are committed. Real ones go in `evals/quotations/private/`, ignored by git. Scoring calls the real model, so it is a manual script and not part of the tests.
- **Consequence:** the synthetic score only catches regressions. It must not be quoted as accuracy.

## 9. Limits and audit seals live in Postgres

- **Context:** servers on Vercel share no memory, and the Neon HTTP driver has no interactive transactions.
- **Decision:** a limit is one `INSERT … ON CONFLICT DO UPDATE`, which Postgres runs for one caller at a time. An audit event gets its number in the same batch, behind a lock per request, and a keyed seal in a second step.
- **Consequence:** no new service or dependency, and both hold when many servers write at once. Each limited request costs one more query, each audit event one more. A flood still reaches the database. If the app stops between the two steps, an event keeps a number without a seal, which the check reports.
