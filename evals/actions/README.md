# Next-step ranking scenarios

Each file holds a fictional snapshot, the expected order (`kind:id`, first is most important) and one line saying why.

**The expected orders were written by an AI agent, the same one that wrote the rules, not by a procurement expert.** Agreement only shows that the rules behave as intended. It does not show that the ranking is right for a real buyer. For that, ask a buyer to order the scenarios without seeing the result, or compare accepted and dismissed actions in `audit_event`.

The orders were written before the first run and not changed afterwards. Scenarios that fail stay in the set.

```
bun run scripts/score-actions.mjs
```

It needs no database, network or key. It reports whether the right actions were found, how often the first one agrees (top-1) and how many pairs are in the expected order (pairwise), next to an oldest-first list of the same actions.

Known failure: in scenario 10, five reminders for one large RFQ rank above a smaller approval, because each reminder carries the full budget of the RFQ. The app limits the damage: it shows at most three silent suppliers per request and never cuts an approval from the list.
