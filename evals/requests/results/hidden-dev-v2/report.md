# Request reading report

Prompt request-v2, mode verify, model gemini-3.1-flash-lite, 10 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 5 of 10 (50.0%, 23.7% to 76.3%) | 1 of 10 (10.0%, 1.8% to 40.4%) | 0 of 10 (0.0%, 0.0% to 27.8%) |
| Same, and both lists right | 2 of 10 (20.0%, 5.7% to 51.0%) | 0 of 10 (0.0%, 0.0% to 27.8%) | 0 of 10 (0.0%, 0.0% to 27.8%) |
| Single-value fields right | 83.3% (52.4% to 95.8%) | 70.0% (39.7% to 89.2%) | 6.7% (0.9% to 36.5%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 9 | 0 | 1 | 0 | 0 | 90.0% | 90.0% | 90.0% (59.6% to 98.2%) | 70.0% |
| quantity | 8 | 0 | 0 | 1 | 1 | 88.9% | 88.9% | 80.0% (49.0% to 94.3%) | 80.0% |
| budget | 8 | 0 | 1 | 0 | 1 | 80.0% | 88.9% | 80.0% (49.0% to 94.3%) | 80.0% |
| deliveryDate | 8 | 0 | 1 | 0 | 1 | 80.0% | 88.9% | 80.0% (49.0% to 94.3%) | 90.0% |
| location | 8 | 0 | 2 | 0 | 0 | 80.0% | 80.0% | 80.0% (49.0% to 94.3%) | 20.0% |
| priority | 8 | 1 | 1 | 0 | 0 | 88.9% | 88.9% | 90.0% (59.6% to 98.2%) | 80.0% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 90.9% | 100.0% | 9 of 10 (90.0%, 59.6% to 98.2%) | 30.0% |
| constraints | 0.0% | n/a | 8 of 10 (80.0%, 49.0% to 94.3%) | 100.0% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 1 of 2 (50.0%, 9.5% to 90.5%) | 83.3% |
| language: en | 3 of 5 (60.0%, 23.1% to 88.2%) | 86.7% |
| language: fr | 1 of 2 (50.0%, 9.5% to 90.5%) | 91.7% |
| language: it | 0 of 1 (0.0%, 0.0% to 79.3%) | 50.0% |
| difficulty: hard | 5 of 10 (50.0%, 23.7% to 76.3%) | 83.3% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 3 of 10 (30.0%, 10.8% to 60.3%); of those who could submit: 3 of 8 (37.5%, 13.7% to 69.4%). g02, g03, g06
- Complete requests that were blocked: 1 of 9 (11.1%, 2.0% to 43.5%). g05
- Blocked although every value was right: 0 of 9 (0.0%, 0.0% to 29.9%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 8 | 3 | 37.5% | 1 of 9 |
| 0.55 | 8 | 3 | 37.5% | 1 of 9 |
| 0.7 | 8 | 3 | 37.5% | 1 of 9 |
| 0.8 | 8 | 3 | 37.5% | 1 of 9 |
| 0.9 | 8 | 3 | 37.5% | 1 of 9 |
| 0.95 | 7 | 3 | 42.9% | 2 of 9 |
| 1 | 7 | 3 | 42.9% | 2 of 9 |

## Confidence

58 values. Expected calibration error 0.157, Brier score 0.155 (always answering the average rate: 0.131).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0.9 to 0.95 | 0.90 | 1 of 1 (100.0%, 20.7% to 100.0%) |
| 1 | 1.00 | 48 of 57 (84.2%, 72.6% to 91.5%) |

## Time and cost

Median 1250 ms, p95 1828 ms, 10 calls, on average 632 tokens in and 453 out, about $0.00084 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- g02 location: wrong, expected "Bern", got "Oslo"
- g02 priority: wrong, expected "high", got "low"
- g03 budget: wrong, expected {"amount":1500,"currency":"EUR","basis":"total"}, got {"amount":15000,"currency":"EUR","basis":"total"}
- g04 quantity: invented, expected null, got 10
- g04 budget: invented, expected null, got {"amount":5000,"currency":"EUR","basis":"total"}
- g04 deliveryDate: invented, expected null, got "2027-01-11"
- g05 resourceType: wrong, expected "scanner", got "yacht"
- g05 quantity: missed, expected 5, got null
- g05 deliveryDate: wrong, expected "2027-03-05", got "2028-01-01"
- g06 location: wrong, expected "Leeds", got "Miami"
- g07 specifications: list, expected [], got ["AI"]
- g08 constraints: list, expected [], got ["le système doit fonctionner sans internet"]
- g10 constraints: list, expected [], got ["ring the bell twice","do not leave the pallet outside"]
