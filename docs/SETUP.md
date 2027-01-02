# Setup

How to configure Procora outside your laptop. Dashboard steps come from the linked pages, read on 2026-12-29. They were not clicked through. Items marked **Unverified** need a check before you rely on them.

## Vercel

The project is `hackapp2`, live at `procora.ch`. The production branch is `ui-green-polish`. Pushing to `main` only creates a preview.

| Variable | Production | Preview | Notes |
|---|---|---|---|
| `DATABASE_URL` | set | set, ignored | Previews use `PREVIEW_DATABASE_URL`, which is **not set** |
| `MAILGUN_API_KEY`, `MAILGUN_DOMAIN`, `MAILGUN_REGION` | set | set, key ignored | `mg.procora.ch`, `eu` |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL` | set | check | The build fails when the secret is missing or under 32 characters, in previews too. Links to suppliers use `NEXT_PUBLIC_APP_URL`, then `BETTER_AUTH_URL`. Sign-in only trusts the origin in `BETTER_AUTH_URL`, so previews need their own value |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `EXA_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY` | set | check | The app does not start without them |
| `STORAGE_*` (six) | set | not set | Uploads do not work in previews |
| `MAILGUN_WEBHOOK_SIGNING_KEY` | set | not needed | See [Mailgun](#mailgun) |
| `MAILGUN_FROM`, `MAILGUN_API_BASE` | not set | not set | Not needed |

"check" means this document does not know which environments the value covers. `lib/env.ts` defines every variable, and `.env.example` explains them. A changed variable only applies to deployments made after the change.

Previews never use the live database or send email: `lib/env.ts` ignores both settings when `VERCEL_ENV` is `preview`. To make a preview usable, give it its own database in `PREVIEW_DATABASE_URL` (see below). Previews built before this change still use the live settings, so do not open old ones.

This depends on "Automatically expose System Environment Variables" in the Vercel project settings, which was on when checked on 2026-12-29.

### Rollback

Use [Instant Rollback](https://vercel.com/docs/instant-rollback) on the project's production tile. Three things to know:

- It restores the old build with its old environment variables.
- It does not touch the database. So far, migrations only add tables and values, which older code ignores.
- New pushes stop going live until you promote a deployment again. On the Hobby plan only the previous deployment is available.

## Neon

### Find the owning account

The live project is not in the Neon account we have access to. To find it:

1. In Vercel, open the project's environment variables and look at the host in `DATABASE_URL`. The part starting with `ep-` identifies the Neon endpoint. **Unverified:** Vercel may refuse to show the value if it was saved as sensitive.
2. Check whether Vercel lists a Neon integration for the project.
3. Ask each past contributor to compare that `ep-` value with the one under **Connect** in their own Neon projects.

If nobody finds it, the connection string is still enough to export everything with `pg_dump` into a project you own. Do that before anything else, because without the account there is no restore.

### Connection strings

The app uses Neon's HTTP driver, and the chat memory opens normal Postgres connections. Use the [pooled string](https://neon.com/docs/connect/connection-pooling) (host containing `-pooler`) for `DATABASE_URL`. Use the direct string, without `-pooler`, for migrations and `pg_dump`.

### Backup and restore

- **History:** Neon can rewind a branch within its [history window](https://neon.com/docs/introduction/restore-window): 6 hours on Free, 1 day by default on paid plans, up to 7 (Launch) or 30 days (Scale). We do not know the plan of the live project.
- **Restore:** Select the branch, then **Backup & Restore**, **Restore from history**. This [overwrites every database on the branch](https://neon.com/docs/introduction/branch-restore) and briefly drops connections. The previous state is kept as a new branch.
- **Copy outside Neon:** `pg_dump --format=custom --file=procora.dump "$DIRECT_URL"`. The file holds personal data, so keep it out of the repository.

Neither path has been tried on this project.

### A separate database for previews

Pick one. Both need the owning account, unless you use a new, separate Neon project.

- **Simplest:** create a [schema-only branch](https://neon.com/docs/guides/branching-schema-only) (a beta feature) and set its connection string as `PREVIEW_DATABASE_URL` for Preview. It copies tables without customer data. The console deletes it after 1 day by default, so change that.
- **One branch per preview:** the [Neon integration for Vercel](https://neon.com/docs/guides/neon-managed-vercel-integration). It sets `DATABASE_URL`, which previews ignore, so `lib/env.ts` would have to change. Normal Neon branches include the parent's data, so previews would hold copies of real records.

### Migrations

**New, empty database:** `bun run db:migrate`.

**Live database:** its tables were created with `db:push`, so it has no migration history. Never run `db:migrate` on it: it would try to create tables that already exist. Do not run `db:push` either, because it can drop columns to match the code. Apply the one new file by hand:

1. Change the schema files, run `bun run db:generate`, and read the SQL it writes.
2. Take a backup.
3. Run that file only, against the direct connection string:

   ```bash
   psql --single-transaction -v ON_ERROR_STOP=1 -f drizzle/0004_name.sql "$DIRECT_URL"
   ```

4. Deploy the code that needs it.

`0003_document_extraction` was applied this way on 2026-12-28.

**Pending: `0004_one_active_selection`.** It allows one active selection per request, and fails if a request already has two. The code works before and after it. Check first, which must return no rows:

   ```sql
   SELECT request_id, count(*) FROM supplier_selection WHERE status <> 'REJECTED' GROUP BY 1 HAVING count(*) > 1;
   ```

**Pending: `0005_ai_run`.** It adds one table and changes nothing else. The code works before it: each AI run then only logs that it was not recorded.

**Pending: `0006_security_layer`.** It adds two tables, `audit_seal` and `rate_limit`, and changes nothing else. The code works before it, but then nothing is limited and no audit event is sealed: the log says so once per server.

`bun run db:reset` does not reset a database: `drizzle-kit drop` removes migration files from the repository. Do not use it.

## Checking the audit trail

`bun run scripts/check-audit.ts` compares every audit event with its seal and lists events that were changed, deleted or added by hand. It only reads. It needs `DATABASE_URL` and the same `BETTER_AUTH_SECRET` as the app that wrote them, so changing the secret makes all older seals look wrong: run the check just before changing it. It also signs everybody out.

## AI run records

Each run of the three AI tasks (reading a request, reading a document, the copilot) leaves one row in `ai_run`: models tried, error types, tokens, time and check results. It holds no text, only a SHA-256 of the input. That is not anonymous: whoever knows or guesses a short text can recognise it. Deleting a user, request or quotation keeps the row without that link.

- A document's stored extraction has the same id as its run.
- The copilot's response contains `runId`.
- A request is saved after it was read, so match `input_hash` with `encode(sha256(convert_to(trim(raw_prompt), 'UTF8')), 'hex')`.

To see failures, fallbacks, time, tokens and cost, export the rows and run the report. It never connects to a database.

```bash
psql -At -c "SELECT coalesce(json_agg(r), '[]') FROM (SELECT task, prompt_version AS \"promptVersion\", status, attempts, latency_ms AS \"latencyMs\", checks FROM ai_run) r" "$DIRECT_URL" > runs.json
bun run scripts/ai-run-report.mjs runs.json
```

## Mailgun

### Domain and region

1. Add the domain in the EU region. The region is chosen when the domain is added.
2. Add the SPF and DKIM records Mailgun shows, plus the tracking CNAME, then verify ([guide](https://documentation.mailgun.com/docs/mailgun/user-manual/domains/domains-verify)). Opens are not reported without the CNAME.
3. Set `MAILGUN_DOMAIN`, and `MAILGUN_REGION=eu`. EU domains use a different API host.

### API key

Use a [domain sending key](https://documentation.mailgun.com/docs/mailgun/user-manual/api-key-mgmt/rbac-mgmt), not an account key: it can only send, and only from this domain. Create it under **Sending**, **Domains**, the domain, **Sending keys**. The app only calls `/v3/<domain>/messages`, so that is enough. We do not know which kind of key is set today.

### Delivery events

Without working events, a sent campaign stays on `SENDING`.

1. In Mailgun, open the webhooks page for the domain and add:

   ```
   https://procora.ch/api/webhooks/mailgun
   ```

2. Select these [events](https://documentation.mailgun.com/docs/mailgun/user-manual/webhooks/webhooks):

   | Mailgun event | Message becomes |
   |---|---|
   | Delivered | `DELIVERED` |
   | Opened | `OPENED` |
   | Temporary failure, permanent failure | `FAILED`; a later delivery corrects it |
   | Spam complaint | `BOUNCED` |
   | Clicked, unsubscribed | no change, only recorded (optional) |

3. Copy the [HTTP webhook signing key](https://documentation.mailgun.com/docs/mailgun/user-manual/webhooks/securing-webhooks) from **Settings**, **API Security**. It is not the API key.
4. Set it as `MAILGUN_WEBHOOK_SIGNING_KEY` in Vercel for Production, then redeploy.

**Verify:** send one RFQ to an address you own. The message should reach `DELIVERED` and the campaign `SENT`. If not, look at the Vercel function log:

| Response | Meaning |
|---|---|
| 403 | Key missing or wrong, or the signature is over 24 hours old |
| 200, no change | The message was not found, or the event already arrived |
| 503 | The database failed. Mailgun [sends the event again](https://documentation.mailgun.com/docs/mailgun/user-manual/webhooks/webhook-retries) |

## File storage

Browsers upload supplier files straight to R2 or S3 with a link valid for 15 minutes. Buyers and approvers download with a link valid for 5 minutes. Allowed: PDF, JPEG, PNG and WebP up to 10 MB.

Keep the bucket **private**. `STORAGE_PUBLIC_URL` is still required, but only as the prefix of the addresses saved in the database. Changing it breaks access to files already uploaded.

For R2, set `STORAGE_ENDPOINT` to `https://<accountId>.r2.cloudflarestorage.com`. For AWS, leave it unset and set `STORAGE_REGION`.

### CORS

Uploads fail until the bucket allows the site. In R2: bucket **Settings**, **CORS Policy** ([guide](https://developers.cloudflare.com/r2/buckets/cors/)). In S3: **Permissions**, **Cross-origin resource sharing**. The same policy works for both:

```json
[
  {
    "AllowedOrigins": ["https://procora.ch"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

For local uploads add `http://localhost:3000`, preferably on a separate test bucket.

If a supplier sees "Upload blocked — storage CORS is not configured", check that the origin matches exactly, with no trailing slash, and that `STORAGE_ENDPOINT` is right. `next.config.ts` also puts the storage address in the content security policy when the app is built, so redeploy after changing it. The browser's Network tab shows the refused `OPTIONS` request.
