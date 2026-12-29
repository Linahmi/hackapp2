# Supplier search ranking

Does the app put the right suppliers first, and does its hand-weighted score beat the order Exa returns? Measured on 16 invented requests and the 204 public web pages the app's own searches found for them.

**The grades were given by an AI, not by a buyer.** The numbers say how well an order agrees with [the grading guide](GRADING.md). They do not say whether a buyer would choose these suppliers, whether a supplier would answer, or whether better suppliers exist that no search found.

## Result

Mean over 8 requests per half, 95% bootstrap interval over requests. Eight requests is few, so the intervals are wide. The change was chosen on `dev`; `test` was run once.

| NDCG@8 | dev | test |
|---|---|---|
| App before | 0.660 [0.55, 0.77] | 0.536 [0.28, 0.77] |
| **App now** | 0.804 [0.69, 0.90] | 0.850 [0.79, 0.91] |
| Exa order (rank fusion of the four queries) | 0.765 [0.66, 0.85] | 0.780 [0.73, 0.83] |
| Exa order, one page per company | 0.806 [0.70, 0.89] | 0.808 [0.75, 0.87] |
| Random order | 0.695 [0.62, 0.76] | 0.741 [0.69, 0.80] |
| *Gain, now minus before* | +0.144 [0.07, 0.22] | +0.314 [0.10, 0.56] |
| *Now minus Exa fusion* | +0.038 [-0.03, 0.10] | +0.070 [0.04, 0.10] |
| *Now minus Exa, one per company* | -0.003 [-0.06, 0.05] | +0.042 [-0.01, 0.08] |

| First three places, test | NDCG@3 | P@3 | MRR |
|---|---|---|---|
| App before | 0.591 | 0.625 | 0.750 |
| App now | 0.792 | 0.833 | 0.938 |
| Exa order (rank fusion) | 0.828 | 0.875 | 1.000 |

What this shows:

- **The filter was the problem, not the weights.** It dropped 32 of 88 good pages (grade 2 or 3) on dev and 34 of 78 on test, largely because it looked for the exact requested words: a page about a "chaise de bureau" missed "chaises de bureau". Two of the 8 test requests returned no supplier at all, although good ones had been found. Before the change the app was no better than a random order at NDCG@8.
- **The score is not shown to beat Exa.** With one page per company on both sides, the two are too close to separate. At the first three places on test, Exa is slightly ahead, also within the noise.
- **The nine weights carry little information.** Equal weights, or resource fit alone, score about the same. They were left as they are: nothing here supports other values.

What changed in the app: weak pages go last instead of disappearing, and a company takes one place. No number was fitted. A bonus for pages found by several queries gave +0.02 on dev and was left out as too small to trust.

Side effect: useless pages the filter used to hide can now appear at the end of the list. Pages come in order of evidence, so a weak page with a higher score can stand below one with a lower score.

## Faults found

Fixed, with a test:
- The filter and the repeated companies, above.
- Names were searched inside other words: "16GB" counted as Great Britain, "usage" as USA, "state" as United States. Fixing it did not raise the dev score (0.705 with it, 0.711 without, on the old filter).
- Scoring one search blocked the server for 7.7 s of CPU on one measured search. It now takes 0.2 s with the same results.

Not fixed:
- Query variant 3 always asks for an "IT equipment reseller", also for gloves or cleaning products. It has the lowest mean grade (1.75 and 1.78, against 2.41 to 2.66 for the others) and found all 11 useless pages. Changing it needs new searches and new grades.
- Exa returned no relevance score for any page, so the 4% of the score meant for it is a constant.
- Exa returns page links under `extras.links`; the app reads `links`, so contact, product and quote links are only guessed from the page address.
- The database stores one supplier per domain, so two companies on linkedin.com, wlw.com or europages become one supplier. It also lists saved matches by score, not in the order of the search.

## Method

- Requests, split and guide were committed before the first search. 64 Exa searches (4 per request, 4 results each), on 29 December 2026, with the app's own queries and settings.
- Every page found is graded, including those the filter removed. Pages were graded in shuffled order without score, filter result or Exa rank. Exception: the addresses of one dev request (`it-laptops-de`) had been seen in Exa order while checking the capture.
- Second grades: the same AI model in a fresh session that saw only the guide and a random fifth of the pages. 35 of 41 identical, all within one step, weighted kappa 0.89. This shows the guide is applied consistently, not that the grades are right: two copies of one model share their mistakes.
- Half of the pages have the top grade, which leaves little room between good orders.
- A second page of a company already shown counts as zero. Companies in a trade directory count separately when the address has `/company/<name>`.
- "Exa order" combines the ranks of the four queries (rank fusion), or takes the best rank.

## Files

| File | Content |
|---|---|
| `requests.json`, `GRADING.md`, `grades.csv` | Requests, guide, AI grades |
| `candidates.json` | Per page: domain, hashes, query and rank, signals, score, and score and filter before this work |
| `second-grades-ai.csv` | The second AI grades |
| `results-dev.json`, `results-test.json` | All numbers. `results-dev-before.json` is the first run, with ablations of the old version |
| `private/` | Not in git: captured pages, grading sheets, list of searches |

```
bun run scripts/score-search.mjs                  # dev, free, a few seconds
bun run scripts/score-search.mjs --split test     # once per finished version
bun run evals/search/prepare.mjs                  # after changing the signals; needs private/
```

`evals/search/capture.mjs` is the only paid step. It skips requests already captured and stops at 80 searches.

## Grade a sample by hand

This needs `private/` on your computer. It takes 41 pages.

1. Read `GRADING.md`. Do not open `grades.csv`.
2. Read `private/second-sample.md` and write a grade from 0 to 3 next to each id in `private/second-grades.csv`. You can stop early: empty lines are ignored. Save a copy elsewhere, since `prepare.mjs` writes this file again.
3. Run `bun run scripts/score-search.mjs --second-grades evals/search/private/second-grades.csv`.

A kappa above about 0.6 means the AI grades are a fair stand-in for yours. Below that, trust your grades and treat the table above as unproven.
