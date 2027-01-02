# Security

What Procora protects, from whom, and what is still open. Written on 2027-01-02 from the code. Nothing here was tested on the live site.

**Status words:** *tested* means an automated test attacks it. *Read* means it was only checked by reading the code. *Unverified* means it depends on something outside this repository.

## What is worth protecting

1. **Supplier prices and documents.** A competitor must not see them.
2. **Buyers' data:** requests, company details, who approves what.
3. **The right to decide:** selecting a supplier, approving, and sending email in a buyer's name.
4. **Paid or limited services:** Gemini, Exa, Mailgun and file storage.
5. **The audit trail,** which says who decided what.

## Who could attack, and what stops them

| Attacker | Defence today | Still open |
|---|---|---|
| **Anonymous visitor** | Every API route needs a session, except four listed in the guard's test (*tested*). Sign-in is limited per address and per account (*tested*). Bodies over 1 MB are refused (*tested*). The app does not start in production with the public or a short secret (*tested*) | Anybody can create an account |
| **Signed-in user of another company** | Each route compares the record's owner or approver with the user (*tested* for quotations, selections, documents and sending; *read* for the others). Limits per account on AI, search, email and awards (*tested*) | There are no companies or roles in the data, only one owner per request. Many accounts mean many allowances |
| **Supplier with a response link** | The link holds 256 random bits, only its hash is stored, it expires and accepts one quotation. It opens one request (*read*). Uploads are limited per link (*read*), and to four file types and 10 MB | Whoever receives the forwarded email can answer. A file can be replaced for 15 minutes after its upload link was made |
| **Someone who plants text** in a document, request or web page | The document reader has no tools. The copilot has no tool that writes, and a person confirms document values. Text aimed at the AI is removed from titles (*tested*). Pages refuse pictures, scripts and connections from unknown addresses, so an AI answer cannot carry data out in a picture's address (*tested* as a header, and once in a browser) | The model can still be misled into a wrong value or a bad suggestion. A link that a person clicks can still lead anywhere |
| **Another website**, using the visitor's session | The cookie is `SameSite=Lax`, and the guard refuses changes that come from another site (*tested*). No other site can show Procora in a frame | |
| **Stolen session** | The cookie cannot be read by scripts and is sent only over HTTPS in production. It lasts 7 days. Signing out ends it | No second factor, no list of sessions, no second check before an award |
| **Someone with access to the database** | Audit events are sealed with a key that is not in the database. `scripts/check-audit.ts` shows changed, deleted and added events (*tested*) | It only shows changes to the audit trail, not to other tables, and does not prevent them |

## The principles, and where they are

| Principle | In plain words | Where | Missing |
|---|---|---|---|
| Complete mediation | Every request is checked, every time | `lib/route-guard.ts` wraps every route. `lib/route-guard.test.ts` fails when a new route has no guard, or is public without being on the list | Pages check access themselves, without such a test |
| Least privilege | Each part can do only what it needs | `lib/copilot/tools.ts` only reads. The chat in `app/api/search/route.ts` takes the conversation and nothing else. `lib/env.ts` keeps previews away from the live database and email | The app uses one database user that can do everything |
| Fail-safe defaults | When in doubt, refuse | `lib/env.ts` stops without a good secret. `db/queries/rate-limits.ts` refuses when the count fails. Unsigned Mailgun events are refused in `lib/mailgun.ts` | Without table `rate_limit` nothing is limited, so that a release works before its migration |
| Separation of duties | One person cannot do everything alone | `lib/procurement-policy.ts` demands an approver for risky awards. An approver decides once, even when two answers arrive together (`db/queries/approvals.ts`) | Buyers choose their own approvers, and could register a second account |
| Defence in depth | If one barrier fails, the next one holds | Cookie setting and guard against other sites. Cleaned input, no tools and the policy in `next.config.ts` against planted text | |
| Economy of mechanism | Few, small, shared mechanisms | One guard, one limit table, one hash function (`lib/keyed-hash.ts`), no new dependency | |
| Auditability | One can find out afterwards who did what | `db/queries/audit.ts`, `lib/audit-seal.ts` | Refused requests are not recorded. A failed audit write does not stop the action |

## Limits

The numbers are in `db/queries/rate-limits.ts`. They were chosen by judgement, not measured. They are counted in Postgres, because servers on Vercel share no memory.

- **They stop** one account or address from using up a budget, flooding suppliers with email, or guessing passwords.
- **They do not stop** an attack from many addresses with many accounts, or a flood of traffic: each attempt still reaches the app and the database. That needs Vercel's firewall.
- More than ten password attempts for one email within 15 minutes, right or wrong, lock password sign-in to it until that time is over, also for its owner. Existing sessions and Google sign-in go on working.
- Time is cut in fixed blocks, so up to twice the number can pass around the end of a block.
- The address comes from `x-forwarded-for`. Vercel sets it itself (*unverified* here). On another host, visitors could invent it.

## What the audit seals cannot show

- The newest events of a request removed together with their seals, or a whole request removed with all of them.
- Events from before the first seal. The script says how many there are.
- Changes made by somebody who also has `BETTER_AUTH_SECRET`, or through the app itself.

## What is still open

Most serious first.

1. **Email addresses are not verified.** Somebody can register a colleague's address first. A buyer who adds that address as approver then shows them the prices and lets them approve. Fixing it means sending a verification email and deciding what happens to existing accounts.
2. **No total spending limit.** Set quotas at Google, Exa and Mailgun. Whether they are set is *unverified*.
3. **Inline scripts are allowed** (`'unsafe-inline'`), because Next.js needs them on static pages. React escapes text, and no page inserts raw HTML, so no way to plant a script is known.
4. **Adding an approver tells whether an email has an account.** It is limited to 30 tries per hour.
5. **Uploaded files are not scanned for viruses,** and nothing proves that the storage bucket is private (*unverified*).

Known bugs are in [Status](STATUS.md).
