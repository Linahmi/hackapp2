# Benchmarks

As of 2026-12-29. **Nothing here is validated on real Procora buyers or documents.** Brackets are 95% intervals. Each linked README has the method, all failures and the command to repeat it.

| Part | Data | n (test) | Result | Baseline | Verdict |
|---|---|---|---|---|---|
| [Request reading](../evals/requests/README.md) | Synthetic | 60 requests | All six main values right: **82%** [70, 89] | Previous version 35%, rules 15% | Clear gain |
| [Document reading](../evals/quotations/README.md), version 1 | Synthetic | 40 documents | All eight values right: **70%** [55, 82] | Rules 0% | Beats rules |
| Document reading, version 3 (in use) | Synthetic | 0 | **Not tested.** 18 of 20 on the documents it was tuned on | | Test run pending |
| [Document conflict checks](../evals/quotations/README.md), values assumed right | Synthetic | 32 clean documents | False alarms: **0** | 8 before price lines were compared | Clear gain |
| [Supplier search](../evals/search/README.md) | Public pages, graded by AI | 8 requests | NDCG@8 **0.850** [0.79, 0.91] | Before 0.536, search engine order 0.808 | Better than before, not proven better than the search engine |
| [Next steps](../evals/actions/README.md) | Synthetic | 23 scenarios | NDCG@5 **0.938**, first action right 78% | Oldest first 0.810 and 35%, highest value first 0.870 and 48% | Better than simple rules |
| Next steps, explanations | Synthetic | 1,128 claims | **0** unsupported, 484 of 484 planted errors caught | | Holds |
| [Copilot](../evals/copilot/README.md) | Synthetic | 10 of 28 questions | 8 of 10 completed [49, 94], no leak, no unverified figure | None yet | **Incomplete** |
| [Learned ranking study](../research/ranking/README.md) | Public, one other company | 12 weeks, 29,717 items | NDCG@10 **0.818** | Best rule 0.756, Procora-style formula 0.599 | Weak evidence: gain 0.063 [0.001, 0.138] |

## Time and cost

At list price. Waiting for rate limits is excluded.

| Part | Median | 95th percentile | Cost |
|---|---|---|---|
| Request reading | 1.4 s | 2.2 s | about $0.0008 per request |
| Document reading, version 3 | 1.9 s | 35.5 s | about $0.0009 per document |
| Copilot, 10 test questions | 5.6 s | 39 s | about $0.0015 per question |

## What not to conclude

- **The same AI wrote most synthetic cases, their labels and the code.** High scores show the code does what was intended, not that buyers would agree.
- **The search grades come from an AI.** Two sessions of one model agree with each other (kappa 0.89 and 0.64), which does not make them right.
- **The next-step scenarios were not held back as a separate test set.**
- **The learned model is not in the app.** It needs roughly 1,000 orders with known outcomes, and Procora does not record actual delivery dates.

## Known failures

- **Hidden instructions in a buyer's request are obeyed.** 3 of 60 test requests changed the budget, place, currency or quantity that way.
- 6 of the 37 test requests that version 2 lets through have a wrong value that matters.
- The copilot once said a rule was not recorded instead of looking it up, and once cited the wrong record.
- The copilot's figure check proves that a number exists in the records, not that it describes the right thing.

## Still to run

1. Document reading, version 3, once on the 40 test documents.
2. Copilot: the other 18 test questions (all unanswerable, cross-user, injection and forbidden-action cases), three repeats, and one large prompt as the baseline.

Both stopped on 2026-12-29 at the Gemini key's free limit of 500 requests per day.
