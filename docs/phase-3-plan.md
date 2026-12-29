# Phase 3: the intelligence system

Base: `feat/phase-3`, from `main` at `b6e13b1`. Each stream branches from the contract commit and is merged back one at a time.

## The loop

```
quotation arrives → document read → checked → supplier knowledge updated
   → business event → candidate actions → ranked with reasons → buyer decides → feedback logged
                                  ↑ the copilot reads the same data through typed tools
```

## Streams and file ownership

| Stream | Branch | Owns |
|---|---|---|
| A. Events and actions | `feat/business-events` | `lib/business-events*`, `lib/action-ranking*`, `db/queries/actions*`, `app/api/actions/**`, `app/components/action-list.tsx`, `evals/actions/**`, `scripts/score-actions.mjs` |
| B. Document intelligence | `feat/document-benchmark` | `lib/quotation-extraction*`, `lib/quotation-checks*`, `lib/quotation-scoring*`, `evals/quotations/**`, `scripts/score-quotations.mjs` |
| C. Ranking study | `feat/ranking-study` | `research/ranking/**` (Python, offline, never deployed) |
| D. Copilot | `feat/procurement-copilot` | `lib/copilot/**`, `app/api/copilot/**`, `app/copilot/**`, `evals/copilot/**`, `scripts/score-copilot.mjs`, the navigation link in `app/components/top-bar.tsx` or its equivalent |
| E. Feedback loop | `feat/intelligence-loop` | `lib/supplier-knowledge*`, `db/queries/supplier-knowledge*`, `db/queries/quotations*`, `lib/procurement-quotations.ts`, `app/api/quotations/**`, `app/requests/[requestId]/compare/**`, `app/components/supplier-*`, `lib/intelligence-loop.test.ts` |
| F. Supplier search ranking | `feat/search-ranking-eval` | `lib/procurement-search*`, `lib/supplier-ranking*`, `evals/search/**`, `scripts/score-search.mjs` |
| G. Request reading | `feat/request-extraction-eval` | `lib/procurement-extraction*`, `lib/procurement-fast-extraction*`, `lib/procurement-location-validation*`, `app/api/procurement/extract/**`, `evals/requests/**`, `scripts/score-requests.mjs` |
| Coordinator | `feat/phase-3` | this file, `docs/BENCHMARKS.md`, `docs/STATUS.md`, `db/procurement-schema.ts`, `package.json`, `.github/**` |

## Contracts

- `BusinessEvent` and `Fact` in `lib/business-events.ts`: every action names the event behind it, and every reason is a fact with a path.
- `SupplierKnowledge` in `lib/supplier-knowledge.ts`, read with `getSupplierKnowledge(userId, supplierIds)`. Until E is merged it returns nothing, which callers must handle as "no history".
- `rankActions(snapshot, today)` keeps its name and arguments. `RankedAction` may only gain fields.
- `documentValuesSchema` keeps its eight fields. B may add new optional data beside it, not inside it.
- No schema change and no new dependency in the app. Python packages live only in `research/`.

## Rules for every number

- State the data source: **synthetic**, **public** or **real**. Nothing here is real-world validation yet.
- Compare with a baseline, give the sample size, and report failures.
- Tune on `dev`, run `test` once per finished version.
