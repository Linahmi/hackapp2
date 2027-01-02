# Supplier search ranking

Does the app put the right suppliers first, and does its hand-weighted score beat the order Exa returns? Measured on 16 invented requests and the 204 public web pages the app's own searches found for them.

**The grades were given by an AI, not by a buyer.** The numbers say how well an order agrees with [the grading guide](GRADING.md). They do not say whether a buyer would choose these suppliers, whether a supplier would answer, or whether better suppliers exist that no search found.

## Result

Mean over 8 requests per half, 95% bootstrap interval over requests. Eight requests is few, so the intervals are wide. The change was chosen on `dev`; `test` was run once. These numbers were measured with the old wording of query 3; see "Query 3" below.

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

- Query 3 asked for an "IT equipment reseller" for every kind of item. See "Query 3" below.
- Exa returns page links under `extras.links`, but the app read `links`, which is always empty. Contact links were found for 0 of the 110 dev pages and now for 6, quote links for 0 and now for 5 (one is a news article about quote software). Coverage is low because Exa returns at most 12 links per page, many of them images. The links are only shown: counting them as page text gave +0.003 NDCG@8 on dev [-0.01, 0.02], below the 0.02 set beforehand, so every score in this file is unchanged. `test` was not evaluated.

Not fixed:
- Exa returned no relevance score for any page, so the 4% of the score meant for it is a constant.
- The database stores one supplier per domain, so two companies on linkedin.com, wlw.com or europages become one supplier. It also lists saved matches by score, not in the order of the search.

## Query 3: "IT equipment reseller" became "reseller"

The wording was fixed before any new search. Only query 3 was searched again, once per request. One search of the 16 (`hard-cryotanks-is`, test) was cut off by a time limit and not repeated, so test has 7 requests here.

| App order, 95% interval | dev, 8 requests | test, 7 requests |
|---|---|---|
| NDCG@8, old wording | 0.788 [0.68, 0.88] | 0.825 [0.76, 0.89] |
| NDCG@8, new wording | 0.804 [0.70, 0.89] | 0.880 [0.84, 0.92] |
| *NDCG@8 difference* | +0.015 [-0.02, 0.06] | +0.055 [-0.02, 0.14] |
| *NDCG@3 difference* | +0.000 [0.00, 0.00] | +0.053 [-0.09, 0.21] |
| *P@3 difference* | +0.000 [0.00, 0.00] | +0.048 [0.00, 0.14] |

| Pages found by query 3, old to new | dev | test |
|---|---|---|
| Mean grade | 1.75 to 2.22 | 1.96 to 2.50 |
| *Difference per request, 95% interval* | +0.47 [0.19, 0.75] | +0.54 [0.04, 1.04] |
| Useless pages | 3 to 0 of 32 | 6 to 0 of 28 |
| Mean grade, IT request (one per half) | 1.50 to 1.50 | 2.25 to 2.25 |
| Mean grade, other requests | 1.79 to 2.32 | 1.92 to 2.54 |
| Good companies no other query finds | 15 to 18 | 13 to 18 |

- **Query 3 finds better pages for items that are not IT, and no worse ones for IT.** With one IT request per half, the second part is weak evidence.
- **The list the user sees is not shown to be better.** The difference is positive in both halves, but every NDCG interval includes zero. The app already put most of the useless pages last.
- These numbers cannot be compared with the table at the top. Both versions are measured against the best order of everything either of them found, and that pool is larger, so the old version scores lower on dev than before (0.788 against 0.804).
- The test half had already been used once, for the ranking change. It is no longer untouched.
- The 33 new pages were graded by a fresh session of the same AI model, mixed with 20 already graded pages and without any sign of which was which. On those 20: 15 identical, all within one step, weighted kappa 0.64, no lean up or down (+0.05). None of the 20 had grade 0, so they do not show whether this grader gives a zero as readily as the first one did. The old grades were kept.

Query 4 always says "enterprise hardware supplier" and does **not** show the same problem: on requests that are not IT its mean grade is 2.46 (dev) and 2.57 (test), level with queries 1 and 2 (2.32 to 2.64), with no useless page in 56. It was left alone.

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
| `candidates-variant-3.json`, `results-variant-3-*.json`, `second-grades-variant-3.csv` | The same for the new wording of query 3, and the grades of the 20 check pages |
| `results-dev.json`, `results-test.json` | All numbers. `results-dev-before.json` is the first run, with ablations of the old version |
| `private/` | Not in git: captured pages, grading sheets, list of searches |

```
bun run scripts/score-search.mjs                  # dev, free, a few seconds
bun run scripts/score-search.mjs --split test     # once per finished version
bun run scripts/score-search.mjs --variant 3      # query 3, old wording against new; add --split test
bun run evals/search/prepare.mjs                  # after changing the signals; needs private/
```

`evals/search/capture.mjs` is the only paid step. It skips requests already captured and stops at 80 searches, all of which are used.

## Grade a sample by hand

This needs `private/` on your computer. It takes 41 pages.

1. Read `GRADING.md`. Do not open `grades.csv`.
2. Read `private/second-sample.md` and write a grade from 0 to 3 next to each id in `private/second-grades.csv`. You can stop early: empty lines are ignored. Save a copy elsewhere, since `prepare.mjs` writes this file again.
3. Run `bun run scripts/score-search.mjs --second-grades evals/search/private/second-grades.csv`.

A kappa above about 0.6 means the AI grades are a fair stand-in for yours. Below that, trust your grades and treat the table above as unproven.
