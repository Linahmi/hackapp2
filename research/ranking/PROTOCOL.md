# Protocol: ranking open deliveries

Written before any model was trained. Changes are listed at the end, with their date and what had been seen by then.

**Data source: public.** BPI Challenge 2019, one anonymised company. This is not Procora data.

## Question

On a Monday, which open purchase order items should a buyer chase first? Can a model learned from an earlier period order them better than simple rules in a later period?

## Seen before this was written

The full audit (counts per activity, category, user and week) and, for events before 20 August 2018 only, waiting times and the share of late items for minimum waits of 0, 7, 14, 21 and 30 days and windows of 7, 14 and 21 days. No model, no rule and no label after 20 August had been looked at.

## Candidates

An item is a candidate at a snapshot if it needs goods, was created 11 to 90 days earlier, and has no goods receipt and no deletion yet.

- **Only goods receipts.** Waiting for goods is the step a buyer can chase with the supplier. Invoice clearing depends on payment terms, which the log does not have, so a late clearing cannot be told from a normal one.
- **From 11 days.** The log has no promised delivery date. Half of the training items arrive within 10.9 days, so an item that has waited 11 has waited longer than usual. Without this limit, a new order would count as a problem.
- **Up to 90 days.** Production also stops asking after 90 days. Otherwise abandoned orders fill the top of every list.

2-way match items need no goods and are excluded. Consignment items are kept, but their value is always 0, so they fall in the lowest tier.

## Target

`late` = the goods are still missing 14 days after the snapshot. An item deleted in those 14 days is not late, because chasing it would be wasted.

`grade` = 0 if not late, otherwise the value tier (1, 2 or 3). The tiers are thirds of the training candidates by value at the snapshot. Gains are 1, 3 and 7.

The window is 14 days because about half of the training candidates are then late (50% and 57% at the two nearest minimum waits), which leaves the most to rank.

## Lists

One list per week and spend area, because buyers are organised by what they buy. Lists with fewer than 20 items, or with no late item, are left out and counted. No sampling.

## Split

| Period | Snapshots (Mondays) | Last label ends |
|---|---|---|
| Train | 2 April to 30 July 2018 (18) | 13 August |
| Validation | 20 August to 24 September 2018 (6) | 8 October |
| Test | 15 October to 31 December 2018 (12) | 14 January 2019 |

The gaps are longer than the 14-day window, so no label overlaps the next period. Training starts in April because the log only holds orders created from January 2018: before April, items close to 90 days old would be missing. The log ends on 17 January 2019, so every test label is complete and no item is censored. The test period includes Christmas and stays as it is.

## What the features may use

Only events up to the snapshot. Three traps, and how they are avoided:

- "Vendor creates invoice" carries the supplier's own date. The buyer learns it later, when the invoice is recorded. These events are removed.
- A vendor's delay rate only counts items whose 25 days (11 + 14) were over at the snapshot.
- The value is the value at the snapshot, not the final one. *(Wrong: see amendment 1.)*

The vendor's identity is not a feature, only its history. Attributes stored once per item (category, spend area) are assumed not to have changed.

## Methods

Rules: random, oldest first, highest value first, a heuristic with the production weights (money 35, urgency 35, blocking 30), vendor delay rate, and vendor delay rate times the gain of the value tier.

Models: logistic regression, LightGBM classifier, LightGBM LambdaMART. The two classifiers predict `late` and are ranked by probability times the gain of the value tier. Hyperparameters are chosen by mean NDCG@10 on validation. Models are fitted on the training period only.

## Evaluation

- NDCG@5, **NDCG@10 (primary)**, Precision@10 and MRR. For the last two, a hit is a late item in the highest value tier.
- 95% bootstrap intervals, 2,000 draws, resampling weeks and spend areas together, since lists sharing either are related.
- The reference is the rule with the best validation NDCG@10. The main result is the paired difference between the best model on validation and that rule. The model wins only if the interval of the difference is above 0.
- Also on test, for description only: calibration, months, unseen vendors, item categories, ablations, learning curves, time, and training on shuffled labels.

Test is evaluated once.

## Amendments

**1. The value is partly hindsight (before the test period was evaluated).** Seen by then: validation results of all rules and models.

In the training period, 21,003 "Change Price" and "Change Quantity" events move the recorded value only 6 times. So the log carries the final order value back to the first event, and the value at the snapshot cannot be recovered. A value of 0 is also ten times as common among items deleted later. Changes:

- The exact value is no longer a model feature. The models only see the value tier.
- The tier stays in the grade and in every method that weighs value, rules included, so no method gains an advantage from it.
- Added on test: a comparison limited to items with no price or quantity change after the snapshot. Their value was certainly known.

On validation, the classifier without any value feature scored 0.814 and with it 0.825, so the first results did not rest on this.

**2. The shuffled-label check uses AUC, not NDCG (same moment).** After shuffling, a model still orders items by something, for example value. Any such fixed order has an NDCG far from the random mean, in either direction, without any leak. Chance is 0.5 for AUC whatever the order.

**3. More breakdowns (same moment).** Vendors without any history at the snapshot, and items that were not in training.

**4. Two descriptive checks corrected (after the test period was evaluated).** Seen by then: all test results. The models, their settings, the reference rule and the main comparison did not change, and the rerun must reproduce them exactly.

- Training on shuffled labels gave an AUC of 0.62 for the classifier. The shuffle keeps the late share of each list, so a model can still learn that some spend areas are late more often, and the AUC was computed over all lists together. It is now computed inside each list, where nothing is left to learn.
- The breakdowns used one list per week for the whole company. With 12 lists and thousands of late items, most scores are near 1 and say little. Each part is now also scored with the lists of the main comparison.
