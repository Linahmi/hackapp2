# Protocol: does passing doubt along the chain help?

Written 2026-12-30, before the simulation was built. Changes go at the end, with the reason.

**Everything here is simulated.** A result can say "it helps if documents, suppliers and buyers behave like this", never "it helps".

## Question

Procora reads offers that can be misread, knows suppliers from short histories, and asks a buyer to check documents before an award. The buyer can check only some. **Are the awards better when each step passes on how sure it is, for the same number of checks?** This is the question of the [phase 4 plan](../../docs/phase-4-plan.md).

## One simulated day

- 6 open requests, each with 2 to 5 offers. Request size: lognormal, median CHF 20,000, sigma 1.
- **True total** of an offer: the request size times a lognormal factor, sigma 0.12.
- **Typed total**: right with probability 0.9. Otherwise the supplier typed 0.80 to 1.00 (70%) or 1.00 to 1.15 (30%) of the true total.
- **Document**: attached for 80% of the offers. An offer without one is paid as typed.
- **Reading**: no value for 5% of the documents. Otherwise each reading has a chance `c` of being right: 70% are easy (Beta(40, 1)), 30% hard (Beta(4, 1.6)), so about 10% are wrong. A wrong value is a subtotal (50%, times 0.75 to 1), a total with tax or extras (30%, times 1 to 1.25) or a slipped decimal (20%, times 10 or 0.1).
- **Confidence** passed on: `c` itself in the base case.
- **Supplier**: late with probability `p` from Beta(0.475, 0.753), the prior that the [supplier study](../../research/supplier-drift/README.md) fitted to public data. Known orders: none for 25%, otherwise 1 + a geometric number with mean 6.
- **A late delivery costs** 10% of the request size. The true cost of an offer is its true total plus `p` times that.
- **A check** shows the buyer the true total of one document. It changes nothing else.

After the day's checks, one offer per request is awarded. **Regret** is its true cost minus that of the best offer.

## Systems

Each chooses the next document to check, one at a time, and then the award.

**Without doubt.** Values are taken as they stand. An unchecked offer with a document counts with the higher of typed and read total, as `evaluateAwardPolicy` does. Lateness is the plain share, or the average of all suppliers when nothing is known.

| Rule | Next check |
|---|---|
| No checks | - |
| Random | Any unchecked document |
| **Today's order** | The order of the app's own `rankActions` for these requests |
| Conflicts first | Typed and read total differ or nothing was read, largest request first, then the rest |
| Winner first | The document of the offer that would win now, largest request first |
| Winner's conflicts first | The same, but only where typed and read total differ or nothing was read, then winner first |

**Confidence, used simply.** Least confident reading first, unread ones before all. Award as above. This is "ask about values under the threshold".

**Doubt passed along (full chain).** For each document, a probability that the read total, the typed total, or neither is right, from the confidence and from whether the two agree. Lateness by shrinkage. The award minimises expected cost. The next check is the one expected to save most, looking one check ahead.

**Parts removed from the full chain:** every reading has the average confidence; plain share instead of shrinkage; both.

One thing is clear before starting: expected cost depends only on the *mean* belief about a supplier, and no check here improves that belief. So for suppliers, "passing doubt" can only mean shrinkage. A range would change nothing in this decision.

## Measures

- **Main: regret as a share of the cost of the best offers, when a quarter of all documents can be checked.** Sums over all requests.
- The same with 0, 10, 50 and 100% checked.
- Checks needed to come within 10% of the regret that remains when everything is checked and lateness is shrunk, or to halve the regret of no checks.
- Share of requests where the best offer is awarded.

Test: 3,000 days per scenario. Intervals: 95%, resampling days 2,000 times, paired.

## Choosing the best simple rule

On 1,000 other days of the base case, before the test: the rule without doubt with the lowest main measure. It is the opponent in every scenario.

## Scenarios

Base case, and one change at a time. The full chain keeps believing the base case, so these are the cases where its doubt is wrong.

| Scenario | Change |
|---|---|
| Flat confidence | The same average confidence for every reading |
| Overconfident | The confidence claims a quarter of the true chance of error |
| Harder documents | Three times the errors, the confidence does not notice |
| Careless suppliers | 25% of the typed totals are wrong, the chain assumes 10% |
| Same mistake twice | When both are wrong, or half of the time when the typed total is wrong, the reading shows the same wrong total |
| Changed suppliers | Half of the suppliers have a new late rate, unknown to their history |
| Close prices, far prices | Sigma 0.04 or 0.30 |
| Lateness costs nothing, or 30% | |

## Decision rules, fixed now

**Passing doubt helps** if both hold:

1. in the base case the full chain has a lower main measure than the best simple rule, with an interval below zero, and the gain is at least 10% of that rule's regret,
2. in no other scenario is it worse, with an interval above zero, by more than 10% of that rule's regret.

If only 1 holds, the answer is "only while the confidence can be trusted", with the scenarios that break it. If 1 fails, the simple rule is the recommendation.

A part of the chain is worth keeping if removing it makes the main measure worse with an interval above zero.

## Known limits, before starting

- The author of the simulation also wrote the chain, and the chain knows the shape of the errors. That flatters it. The scenarios only cover the ways to be wrong that I thought of.
- The error rates are assumed. When experiments 1 and 2 have measured readings and confidences, the base case is run again with those, as a separate result.
- A check is always right and all checks cost the same. The buyer always does what the system proposes.
- Only the total is misread, not the delivery time or the validity.

## Details settled while building, before any system was compared

- Lateness cost is known to every system in every scenario. It is a preference of the buyer, not a doubt.
- When neither total is right, the chain takes the typed total divided by its mean error (0.9525).
- Two equal totals count as certain for the chain.
- Ties: the largest request first, then the cheapest offer. "Today's order" is computed once per day, from the values before any check.
- The share of documents checked is rounded to whole documents per day, and the curve has steps of 5%.
- Days in the unit tests, for choosing the rule and for the test use different seeds.
