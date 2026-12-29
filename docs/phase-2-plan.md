# Phase 2 workstreams

Base: `feat/phase-2`, branched from `main` at `0dc2786`. Every workstream branches from the contract commit and is merged back into `feat/phase-2` one at a time.

## Dependency map

```
contracts (this commit)
 ├─ A  feat/action-ranking            needs PolicyEvaluation, PolicyDocument, audit types
 ├─ B  fix/approval-document-totals   implements the policy contract
 ├─ C  feat/quotation-eval-harness    needs DocumentValues only
 ├─ D  docs/setup-and-status          reads everything, changes no app code
 └─ E  chore/lint-fixes               files no other stream touches
        └─ F  deferred lint, after A and B are merged
```

## File ownership

| Stream | Owns |
|---|---|
| A | `lib/action-ranking*`, `db/queries/actions.ts`, `db/queries/index.ts`, `app/api/actions/**`, `app/components/action-list.tsx`, `app/requests/page.tsx`, `evals/actions/**`, `scripts/score-actions.mjs` |
| B | `lib/procurement-policy*`, `lib/procurement-quotations.ts`, `db/queries/quotations.ts`, `db/queries/approvals.ts`, `app/api/procurement/requests/**`, `app/api/quotations/**`, `app/api/approvals/**`, `app/requests/[requestId]/**`, `app/approvals/page.tsx`, `app/components/policy-checks.tsx`, `app/components/document-check.tsx` |
| C | `lib/quotation-scoring*`, `lib/quotation-extraction.ts`, `lib/quotation-checks*`, `evals/quotations/**`, `scripts/score-quotations.mjs` |
| D | `docs/**` except this file, `README.md`, `.env.example`, `.gitignore`, `.github/workflows/ci.yml`, `lib/mailgun.test.ts`, `app/api/webhooks/mailgun/route.test.ts`, new `lib/env.test.ts` |
| E | `app/components/{notification-bell,prompt,command-palette}.tsx`, `components/theme-provider.tsx`, `app/search/search-results.tsx` |
| Coordinator | `db/procurement-schema.ts`, `drizzle/**`, `package.json`, `lib/procurement-export.ts` |

## Shared contracts

- **Policy:** `evaluateAwardPolicy({ document, quotation, ... })` takes a required `PolicyDocument` and returns `assessedTotal`, the amount every limit is checked against. Build the argument with `policyDocument(row)`.
- **Quotations:** `listQuotationsForRequest` loads `documentExtraction` with each quotation.
- **Action feedback:** stored in `audit_event` as `action_accepted` and `action_dismissed`, so no table or migration is needed.
- **Database:** no stream changes the schema. The live database already has everything Phase 2 needs.

## Main conflict risks

| Risk | Handling |
|---|---|
| A and B both depend on the policy | Signature fixed here; only B edits the file |
| A, B and lint all touch pages | `compare` and `approvals` pages belong to B; their old lint errors wait for F |
| C and B both use extraction values | `DocumentValues` is frozen; only C may edit `quotation-checks.ts`, and only additively |
