# Does passing doubt along the whole chain help?

**Simulated, 3,000 days per scenario.** No real documents, suppliers or buyers. Design and decision rules, fixed before the run: [PROTOCOL.md](PROTOCOL.md).

Offers can be misread or mistyped, suppliers can be late, and the buyer can check only some documents. A system chooses which to check, then which offer to award. **Regret** is what its awards cost more than the best offers, as a share of the cost of the best offers.

## Result

| System, base case | 0% checked | 10% | **25%** | 100% |
|---|---|---|---|---|
| Today's order in the app | 0.46% | 0.39% | **0.35%** | 0.22% |
| Conflicts first (best simple rule, chosen on other days) | 0.46% | 0.29% | **0.23%** | 0.22% |
| Least confident reading first | 0.46% | 0.37% | **0.30%** | 0.22% |
| Full chain | 0.55% | 0.21% | **0.19%** | 0.18% |
| Full chain without confidence | 0.84% | 0.22% | **0.19%** | 0.18% |
| Full chain without shrinkage | 0.58% | 0.24% | **0.23%** | 0.22% |

- By the rules fixed beforehand, **passing doubt helps in this simulation**: -0.04 points [-0.06, -0.02] against the best simple rule, 17% of its regret. In none of the other ten scenarios is the chain worse.
- **Almost all of that comes from one part: shrinkage of the suppliers' late rates.** Without it, the chain is no better than the simple rule at 25% checked.
- **The confidence of the reading adds nothing at 25% checked** (0.00 points [0.00, 0.00]), so by the rules it is not worth keeping. About a quarter of the documents disagree with the typed total or were not read, so this budget covers nearly all doubtful ones, in any order.
- **With no checks at all, the chain is worse than the simple rules** (0.55% against 0.46%). It averages in misread decimals, which can be ten times too high.

## A simpler system, added after seeing the result

This comparison was **not planned**, so it is a hint, not a test. Conflicts first, plus shrinkage, without probabilities or a search for the next check:

| 25% checked | Conflicts first, with shrinkage | Full chain | Difference |
|---|---|---|---|
| Base case | 0.20% | 0.19% | 0.00 [-0.01, 0.00] |
| Harder documents | 0.24% | 0.20% | -0.04 [-0.06, -0.03] |
| Careless suppliers | 0.23% | 0.20% | -0.02 [-0.04, -0.01] |
| Same mistake twice | 0.33% | 0.29% | -0.04 [-0.06, -0.02] |
| Far prices | 0.11% | 0.10% | -0.01 [-0.02, 0.00] |
| The other six | | | none clear |

The full chain earns its complexity when checks are scarce (0.21% against 0.26% at 10% checked) or errors are common. Otherwise the simple system does the same.

## What this means for the app

1. **Changed afterwards: disagreeing documents move up.** Until ranker `events-1`, an unconfirmed document that disagrees with the typed total got the same "blocking" points as one that agrees. `events-2` gives it 3 of 100 points more, the level that confirmed disagreements already had. On the 1,000 practice days, today's order then goes from 0.39% to 0.37% at 10% checked, and from 0.31% to 0.30% at 25%. That is a small part of the gap to conflicts first. The order has other aims too, such as long waits, which this simulation does not reward, so it was not tuned further. The table above is from `events-1`.
2. **Worth considering: shrink supplier rates from few orders**, as the [supplier study](../../research/supplier-drift/README.md) on public data also found.

## Limits

- The author of the simulation also wrote the chain, and the chain knows the shape of the errors. That flatters it. "Conflicts first" is flattered as well: two equal totals are wrong only in one scenario.
- The error rates are assumed, not measured. The base case will be run again with the readings of the document studies.
- The differences are small in money: 0.04% of the awarded cost. All systems award the best offer in 88% to 91% of the requests.
- A check is always right, all checks cost the same, and only totals are misread.

## Run it

```
bun run scripts/simulate-chain.mjs choose   # the best simple rule, on days of its own → chosen-rule.json
bun run scripts/simulate-chain.mjs test     # everything above, 2 to 3 minutes → results.json
bun run scripts/simulate-chain.mjs after    # the simpler system → results-after.json
```

The simulated ranking of documents calls the app's own `rankActions`.
