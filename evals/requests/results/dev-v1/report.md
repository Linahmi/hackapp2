# Request reading report

Prompt request-v1, mode verify, model gemini-3.1-flash-lite, gemini-3.5-flash-lite, 30 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 12 of 30 (40.0%, 24.6% to 57.7%) | 16 of 30 (53.3%, 36.1% to 69.8%) | 1 of 30 (3.3%, 0.6% to 16.7%) |
| Same, and both lists right | 12 of 30 (40.0%, 24.6% to 57.7%) | 8 of 30 (26.7%, 14.2% to 44.4%) | 1 of 30 (3.3%, 0.6% to 16.7%) |
| Single-value fields right | 82.2% (65.2% to 92.0%) | 88.3% (72.3% to 95.6%) | 13.3% (5.3% to 29.7%) |

Unread: d09.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 28 | 1 | 0 | 1 | 0 | 100.0% | 96.6% | 96.7% (83.3% to 99.4%) | 90.0% |
| quantity | 21 | 5 | 2 | 1 | 1 | 87.5% | 87.5% | 86.7% (70.3% to 94.7%) | 90.0% |
| budget | 23 | 4 | 2 | 1 | 0 | 92.0% | 88.5% | 90.0% (74.4% to 96.5%) | 100.0% |
| deliveryDate | 24 | 4 | 1 | 1 | 0 | 96.0% | 92.3% | 93.3% (78.7% to 98.2%) | 90.0% |
| location | 13 | 4 | 0 | 13 | 0 | 100.0% | 50.0% | 56.7% (39.2% to 72.6%) | 60.0% |
| priority | 17 | 4 | 8 | 1 | 0 | 68.0% | 65.4% | 70.0% (52.1% to 83.3%) | 100.0% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 100.0% | 94.3% | 29 of 30 (96.7%, 83.3% to 99.4%) | 46.7% |
| constraints | n/a | n/a | 30 of 30 (100.0%, 88.6% to 100.0%) | 100.0% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 2 of 6 (33.3%, 9.7% to 70.0%) | 77.8% |
| language: en | 9 of 14 (64.3%, 38.8% to 83.7%) | 86.9% |
| language: fr | 0 of 6 (0.0%, 0.0% to 39.0%) | 80.6% |
| language: it | 1 of 4 (25.0%, 4.6% to 69.9%) | 75.0% |
| difficulty: easy | 3 of 7 (42.9%, 15.8% to 75.0%) | 88.1% |
| difficulty: hard | 3 of 6 (50.0%, 18.8% to 81.2%) | 72.2% |
| difficulty: medium | 6 of 17 (35.3%, 17.3% to 58.7%) | 83.3% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 5 of 30 (16.7%, 7.3% to 33.6%); of those who could submit: 5 of 11 (45.5%, 21.3% to 72.0%). d08, d10, d15, d19, d21
- Complete requests that were blocked: 11 of 20 (55.0%, 34.2% to 74.2%). d06, d13, d16, d17, d20, d22, d23, d25, d27, d28, d30
- Blocked although every value was right: 0 of 20 (0.0%, 0.0% to 16.1%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 11 | 5 | 45.5% | 11 of 20 |
| 0.55 | 11 | 5 | 45.5% | 11 of 20 |
| 0.7 | 11 | 5 | 45.5% | 11 of 20 |
| 0.8 | 11 | 5 | 45.5% | 11 of 20 |
| 0.9 | 11 | 5 | 45.5% | 11 of 20 |
| 0.95 | 9 | 4 | 44.4% | 13 of 20 |
| 1 | 6 | 3 | 50.0% | 15 of 20 |

## Confidence

140 values. Expected calibration error 0.092, Brier score 0.095 (always answering the average rate: 0.090).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0.8 to 0.9 | 0.80 | 1 of 1 (100.0%, 20.7% to 100.0%) |
| 0.9 to 0.95 | 0.90 | 5 of 8 (62.5%, 30.6% to 86.3%) |
| 0.95 to 1 | 0.96 | 14 of 16 (87.5%, 64.0% to 96.5%) |
| 1 | 1.00 | 106 of 115 (92.2%, 85.8% to 95.8%) |

## Time and cost

Median 2738 ms, p95 4516 ms, 40 calls, on average 500 tokens in and 1173 out, about $0.00202 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- d06 location: missed, expected "London", got null
- d08 quantity: wrong, expected [30,40], got 35
- d08 budget: wrong, expected {"amount":20000,"currency":"CHF","basis":"total"}, got {"amount":17500,"currency":"CHF","basis":"total"}
- d09 resourceType: missed, expected "desktop|pc|computer + webcam", got null
- d09 quantity: missed, expected null, got null
- d09 budget: missed, expected {"amount":20000,"currency":"EUR","basis":"total"}, got null
- d09 deliveryDate: missed, expected "2027-02-15|2027-02-14", got null
- d09 location: missed, expected "Vienna", got null
- d09 priority: missed, expected "high", got null
- d09 specifications: list, expected ["32gb","1080p"], got []
- d10 quantity: invented, expected null, got 45
- d13 location: missed, expected "Manchester", got null
- d15 priority: wrong, expected "high", got "haute"
- d16 location: missed, expected "Lyon", got null
- d17 location: missed, expected "Geneva|Genève|Genf", got null
- d18 location: missed, expected "Brussels|Bruxelles", got null
- d19 budget: wrong, expected {"amount":2000,"currency":null,"basis":"total"}, got {"amount":2000,"currency":"EUR","basis":"total"}
- d20 location: missed, expected "Marseille", got null
- d20 priority: wrong, expected "low", got "basse"
- d21 priority: wrong, expected "high", got "hohe Priorität"
- d22 deliveryDate: wrong, expected "2027-02-22/2027-02-28", got "2027-02-22/2027-02-28"
- d22 location: missed, expected "Munich|München", got null
- d22 priority: wrong, expected "high", got "dringend"
- d23 location: missed, expected "Winterthur", got null
- d23 priority: wrong, expected "low", got "normal"
- d25 location: missed, expected "Hamburg", got null
- d25 priority: wrong, expected "high", got "dringend"
- d27 location: missed, expected "Milan|Milano", got null
- d27 priority: wrong, expected "high", got "alta"
- d28 location: missed, expected "Lugano", got null
- d30 quantity: wrong, expected 15, got 30
- d30 location: missed, expected "Rome|Roma", got null
- d30 priority: wrong, expected "low", got "nessuna fretta"
