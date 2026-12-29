# Ranking study: which open deliveries to chase first

**Data source: public**, one anonymised company in 2018. Nothing here is validated on Procora users. The design, and every change to it, is in [PROTOCOL.md](PROTOCOL.md). All numbers are in [results.json](results.json).

## Answer

**A learned model beats the best simple rule, but only just.** NDCG@10 rises from 0.756 to 0.818: +0.063, with a 95% interval of [0.001, 0.138]. The interval touches zero as soon as part of the data is left out, so this is weak evidence, not a proven win.

**A better rule brings most of the gain.** Multiplying the value tier by the vendor's past delay rate beats a heuristic with the production weights by 0.157 [0.099, 0.226], without any training.

## Test results

12 weekly snapshots, 15 October to 31 December 2018: 77,079 rows, 29,717 items, 1,051 vendors, 178 lists (one per week and spend area). Intervals are 95%, resampling weeks and spend areas.

| Method | NDCG@5 | NDCG@10 | Precision@10 | MRR | NDCG@10 minus best rule |
|---|---|---|---|---|---|
| Random | 0.376 | 0.384 | 0.270 | 0.459 | -0.372 [-0.438, -0.304] |
| Oldest first | 0.426 | 0.432 | 0.305 | 0.464 | -0.324 [-0.389, -0.250] |
| Vendor delay rate | 0.434 | 0.446 | 0.321 | 0.410 | -0.310 [-0.409, -0.217] |
| Production-style heuristic | 0.589 | 0.599 | 0.543 | 0.679 | -0.157 [-0.226, -0.099] |
| Highest value first | 0.670 | 0.691 | 0.673 | 0.769 | -0.065 [-0.134, 0.000] |
| **Vendor delay rate x value** (best rule) | 0.771 | 0.756 | 0.699 | 0.877 | |
| Logistic regression | 0.770 | 0.763 | 0.714 | 0.893 | +0.007 [-0.039, 0.056] |
| **LightGBM classifier** (chosen on validation) | 0.829 | 0.818 | 0.770 | 0.898 | +0.063 [0.001, 0.138] |
| LightGBM LambdaMART | 0.824 | 0.819 | 0.769 | 0.886 | +0.063 [0.002, 0.132] |

A relevant item is one whose goods are still missing 14 days later, weighted by value tier. For Precision@10 and MRR it must also be in the highest tier.

## How solid is it?

- **The win is fragile.** For NDCG@5 and MRR the interval includes zero. It also does for items whose value was certainly known at the snapshot (+0.052 [-0.013, 0.128]) and for items not seen in training (+0.062 [0.000, 0.137]).
- **The gain shrank.** It was 0.18 on validation, which also chose the settings, and 0.06 on test.
- **Ranking-specific training did not help.** LambdaMART and the plain classifier are equal.
- **Probabilities must not be shown as they are.** 60% of the test items were late, against 53% in training. The classifier says 15% where 44% were late. Its Brier score is 0.219, against 0.236 for the vendor's rate and 0.245 for a constant. Its AUC is 0.763.
- **By month**, model against best rule: October 0.794 and 0.708, November 0.761 and 0.690, December 0.876 and 0.832.
- **By category**: consignment +0.114 [0.025, 0.185], invoice before goods +0.064 [-0.002, 0.141], invoice after goods -0.004 [-0.071, 0.072].
- **New vendors**: for the 164 vendors not in training, +0.012 [-0.067, 0.128] over 23 lists, so no visible gain. Vendors with no history at all fill only one list, which is too few to judge.
- **What the model uses**: without vendor history its NDCG@10 falls to 0.768, and without waiting time and progress to 0.773. Without the category group it is 0.845, higher than the full model. That was seen on test, so it is not a result to build on.

Leakage checks: features do not change when later events are removed or moved, vendor history only counts outcomes known at the snapshot, and no list or label window crosses a period. After training on shuffled outcomes, the AUC inside the lists is 0.52. Contributions add up to the score within 1e-13.

## How much history is needed?

NDCG@10 on test when training on a random part of the purchase orders. The best rule scores 0.756.

| Purchase orders | Runs | Range |
|---|---|---|
| 30 | 5 | 0.699 to 0.744 |
| 100 | 5 | 0.663 to 0.809 |
| 300 | 5 | 0.742 to 0.794 |
| 1,000 | 5 | 0.779 to 0.808 |
| 3,000 | 5 | 0.789 to 0.812 |
| 16,557 | 1 | 0.818 |

Below about 1,000 orders with known outcomes, the model can lose to the rule. This is optimistic: the vendor history still came from the whole company. More weeks did not help: one weekly snapshot (0.827) did as well as 18 (0.818).

LightGBM trains in about 2 seconds with 6 threads and scores 1,000 items in about 11 ms.

## What this means for Procora

**Transfers**: the method (snapshots, no hindsight, a rule as the bar to beat), and the idea that a supplier's past delays belong in the ranking. Start with that rule, not with a model.

**Does not transfer**: the trained model, its weights and these scores.

- One company with thousands of orders a month. Procora ranks RFQs, quotations and approvals, which this log does not contain.
- The log has no promised delivery date. "Late" means "still missing 14 days later", which can be normal for a slow product.
- Values were linearly transformed for anonymity, and the final order value is written back to the first event. The value tier therefore contains some hindsight, in every method.
- "Production-style heuristic" uses the production weights on the closest fields of this log. It is not a test of `lib/action-ranking.ts`.
- **No causal claim.** The model predicts delay. It does not show that chasing an item makes it arrive sooner, and the log has no user feedback.
- An item is one order line, so one order can fill several places: the top 10 held 8.1 different orders on average.

**What Procora must log before it can learn itself:**

1. Every list shown: time, all candidates, their features at that moment, order and ranking version.
2. What the user did with each action: opened, done, postponed or dismissed, and when.
3. The outcome: supplier answer, promised and actual delivery date, approval time.
4. A small, deliberate variation in the order. Without it, users only react to what was already on top, and the effect of an action cannot be measured.

## Reproduce

Needs [uv](https://docs.astral.sh/uv/) and Python 3.14. Put `BPI_Challenge_2019.xes` (729 MB) in a folder outside the repository. Its size and MD5 are checked, and it is converted once to parquet.

```
uv run study.py <data folder> --final
```

This takes about 10 minutes and writes `results.json`. Without `--final`, the test period is not touched. `uv run pytest` runs the tests on a small fictional log, without the dataset.

## Data

van Dongen, B.F. (2019). *BPI Challenge 2019*. 4TU.ResearchData. Dataset. https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1. Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The log was filtered and turned into weekly snapshots. The dataset is not in this repository.

| Audit | Count |
|---|---|
| Items / events / vendors / purchase orders | 251,734 / 1,595,923 / 1,975 / 76,349 |
| 3-way match, invoice before goods receipt | 221,010 |
| 3-way match, invoice after goods receipt | 15,182 |
| Consignment (value always 0) | 14,498 |
| 2-way match (needs no goods, excluded) | 1,044 |
| Events before 2018 / from 17 January 2019, removed | 318 / 2,338 |
| Supplier-dated invoice and debit events, removed | 226,174 |
| Events by batch users / with no user | 156,187 / 399,090 |
| Kept items still open when the log ends | 8,201 |
