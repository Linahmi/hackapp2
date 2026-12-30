# Next-step ranking scenarios

**Synthetic data.** Each file holds a fictional snapshot, the expected order (`kind:id`, first is most important), one grade per expected action and one line saying why. Grades: 3 = do it today, 2 = do it this week, 1 = can wait. An action that is not expected counts as 0.

**The expected orders and the grades were written by an AI agent, the same one that wrote the rules, not by a procurement expert.** Agreement only shows that the rules behave as intended. It does not show that the ranking is right for a real buyer. For that, ask a buyer to order the scenarios without seeing the result, or compare the `actions_shown`, `action_accepted` and `action_dismissed` rows in `audit_event`.

Scenarios 01 to 12 are from phase 2. Scenarios 13 to 27 cover the new events. Their orders and grades were committed before the ranker supported these events. The grades of 01 to 12 were added later, and their orders were not changed. No weight was tuned on any scenario, and scenarios that fail stay in the set.

```
bun run scripts/score-actions.mjs
```

It needs no database, network or key, always gives the same numbers, and writes them to `results.json`.

## Results of ranker `events-2`

Since `events-2`, a document that disagrees with the typed figures gets the higher blocking share (0.8 instead of 0.7) before it is confirmed too, not only after. Every number below is the same as with `events-1`, because **no scenario holds an unconfirmed document that disagrees**. So this set shows that nothing else moved, not that the change is right. The reason for it is a [simulation](../chain/README.md).

The right set of actions is found in 27 of 27 scenarios. The order is measured on the 23 scenarios with two or more actions (100 pairs):

| Order | NDCG@5 | MRR | P@3 | Top-1 | Pairwise |
|---|---|---|---|---|---|
| **Ranking** | 0.938 | 0.877 | 0.732 | 0.783 | 0.820 |
| Oldest first | 0.810 | 0.616 | 0.659 | 0.348 | 0.470 |
| Highest value first (approval tier) | 0.870 | 0.696 | 0.717 | 0.478 | 0.660 |
| Random, mean of 1000 seeds | 0.846 | 0.675 | 0.695 | 0.423 | 0.496 |
| Without money | 0.943 | 0.870 | 0.732 | 0.739 | 0.830 |
| Without urgency | 0.935 | 0.815 | 0.746 | 0.652 | 0.780 |
| Without blocking | 0.913 | 0.793 | 0.703 | 0.652 | 0.720 |
| Expected order (the maximum) | 1.000 | 1.000 | 0.746 | 1.000 | 1.000 |

- Every row orders the same actions, so the table measures the order only, not the detection.
- MRR looks at the first expected action only. P@3 counts grades 2 and 3. Its maximum is below 1 because short lists hold routine tasks too.
- **Money adds nothing measurable here.** Without it, NDCG@5 and pairwise are slightly better and top-1 is one scenario worse. The set is too small to decide whether to lower its weight.
- When each weight changes by 20% in every combination, the first action changes in 62 of 598 runs.

## Explanations

`lib/action-ranking-faithfulness.ts` recomputes every number, date, amount, tier and name in the texts from the snapshot, and checks that the points follow from the text. 0 of 1,128 claims in 70 actions are unsupported. With one number or supplier name changed at a time, it notices 484 of 484 changes. It does not judge the meaning of the other words, and it misses an invented name written in lower case.

## Known failures

- **10**: five reminders for one large RFQ rank above a smaller approval, because each reminder carries the full budget of the RFQ. The app limits the damage: it shows at most three silent suppliers per request and never cuts an approval from the list.
- **19**: an older reminder ranks above asking for a lead time that decides whether a delivery is possible.
- **22**: an expired link ranks above an offer that lapses tomorrow. All urgency is equal, whether or not the loss can be undone.
- **23**: the first two actions are swapped by one point, a routine reminder with a larger budget ranks above a small approval and an offer that lapses in five days, and a missing total price ranks last.
- **24**: an old, incomplete set of quotations ranks above a large unconfirmed document.
- **25**: reminders for a possible duplicate rank above settling the duplicate. The score knows nothing about actions that make other actions pointless.
