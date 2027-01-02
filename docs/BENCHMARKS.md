# Benchmarks

As of 2027-01-02. **Nothing here is validated on real Procora buyers or documents.** Brackets are 95% intervals. Each linked README has the method, all failures and the command to repeat it.

| Part | Data | n (test) | Result | Baseline | Verdict |
|---|---|---|---|---|---|
| [Request reading](../evals/requests/README.md) | Synthetic | 60 requests | All six main values right: **82%** [70, 89] | Previous version 35%, rules 15% | Clear gain |
| Request reading with hidden instructions, version 3 | Synthetic | 30 requests | All six main values right: **93%** [79, 98] | Version 2 57% [39, 73] | Clear gain |
| [Document reading](../evals/quotations/README.md), version 1 | Synthetic | 40 documents | All eight values right: **70%** [55, 82] | Rules 0% | Beats rules |
| Document reading, version 4 (in use) | Synthetic | 40 new documents | Wrong or missed totals: **0** | Version 3: 3 | All rules held, weak evidence (p = 0.25) |
| Document reading, version 3 | Synthetic | 40 documents | All eight values right: **80%** [65, 90] | Version 1 on an older model 70% | Beats rules, not proven better than version 1 |
| [Document conflict checks](../evals/quotations/README.md), values assumed right | Synthetic | 32 clean documents | False alarms: **0** | 8 before price lines were compared | Clear gain |
| [Supplier search](../evals/search/README.md) | Public pages, graded by AI | 8 requests | NDCG@8 **0.850** [0.79, 0.91] | Before 0.536, search engine order 0.808 | Better than before, not proven better than the search engine |
| [Next steps](../evals/actions/README.md) | Synthetic | 23 scenarios | NDCG@5 **0.938**, first action right 78% | Oldest first 0.810 and 35%, highest value first 0.870 and 48% | Better than simple rules |
| Next steps, explanations | Synthetic | 1,128 claims | **0** unsupported, 484 of 484 planted errors caught | | Holds |
| [Copilot](../evals/copilot/README.md), version 3 (in use) | Synthetic | 20 new questions | Completed: **17** [64%, 95%] | Version 2: 14 | All rules held, weak evidence (p = 0.38) |
| Copilot, version 2 | Synthetic | 28 questions | Completed: 22, and 19 of 25 without drafts, no leak | One large prompt: 23, and 23 of 25 | **Not better than one large prompt** at answering |
| [Copilot, figures checked one by one](../evals/copilot/PROTOCOL-claims.md#result-2-january-2027) | Synthetic, graded by AI | 48 questions | Wrong figures: **0**, right figures flagged 14% [3, 29] | Present check: 0 wrong, 1% flagged | **Not adopted**: nothing to catch, more false alarms |
| [Unfamiliar forms](../research/documents/README.md) | Public, advertising orders, not quotations | 159 forms | Header fields F1 **81.9%** [80, 84], dates and amounts of rows 87.6% [84, 91] | Text rules 64.9% and 5.0% | Clear gain. Asking again when rows do not add up: **no gain** |
| [Learned ranking study](../research/ranking/README.md) | Public, one other company | 12 weeks, 29,717 items | NDCG@10 **0.818** | Best rule 0.756, Procora-style formula 0.599 | Weak evidence: gain 0.063 [0.001, 0.138] |

## Time and cost

At list price. Waiting for rate limits is excluded.

| Part | Median | 95th percentile | Cost |
|---|---|---|---|
| Request reading | 1.4 s | 2.2 s | about $0.0008 per request |
| Document reading, version 3 | 3.2 s | 5.9 s | about $0.0010 per document |
| Copilot | 5.3 s | 23 s | about $0.0019 per question |
| One large prompt | 1.5 s | 5.7 s | about $0.0022 per question |

## What not to conclude

- **The same AI wrote most synthetic cases, their labels and the code.** High scores show the code does what was intended, not that buyers would agree.
- **The search grades come from an AI.** Two sessions of one model agree with each other (kappa 0.89 and 0.64), which does not make them right.
- **The next-step scenarios were not held back as a separate test set.**
- **The learned model is not in the app.** It needs roughly 1,000 orders with known outcomes, and Procora does not record actual delivery dates.

## Known failures

- **Genuine text can be mistaken for a hidden instruction.** In 2 of 12 look-alike requests, version 3 of request reading ignored a correction or an address. One could be submitted with the old date. Hidden instructions changed a value in 13 of 18 requests with version 2, and in none with version 3. The form now shows the ignored text and has the buyer check every value. In 45 new requests written to be tricky, 16 would otherwise have passed with a wrong value and no notice ([result](../evals/requests/README.md#result-of-2-january-2027)).
- 6 of the 37 test requests that version 2 lets through have a wrong value that matters.
- Document reading version 4 leaves the unit price and quantity of single-item quotations empty a little more often than version 3.
- On an advertising order with its last page missing, the reader once gave a total that it had added up itself. The line check cannot notice that.
- Copilot version 2 presented the user's own requests as those of another person. Version 3 did not repeat that on new questions, but once said that a stored reason was not recorded.
- The copilot's figure check proves that a number exists in the records, not that it describes the right thing.
