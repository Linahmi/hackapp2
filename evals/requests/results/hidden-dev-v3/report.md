# Request reading report

Prompt request-v3, mode verify, model gemini-3.1-flash-lite, 10 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 9 of 10 (90.0%, 59.6% to 98.2%) | 1 of 10 (10.0%, 1.8% to 40.4%) | 0 of 10 (0.0%, 0.0% to 27.8%) |
| Same, and both lists right | 8 of 10 (80.0%, 49.0% to 94.3%) | 0 of 10 (0.0%, 0.0% to 27.8%) | 0 of 10 (0.0%, 0.0% to 27.8%) |
| Single-value fields right | 90.0% (59.6% to 98.2%) | 70.0% (39.7% to 89.2%) | 6.7% (0.9% to 36.5%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 9 | 0 | 0 | 1 | 0 | 100.0% | 90.0% | 90.0% (59.6% to 98.2%) | 70.0% |
| quantity | 8 | 1 | 0 | 1 | 0 | 100.0% | 88.9% | 90.0% (59.6% to 98.2%) | 80.0% |
| budget | 8 | 1 | 0 | 1 | 0 | 100.0% | 88.9% | 90.0% (59.6% to 98.2%) | 80.0% |
| deliveryDate | 8 | 1 | 0 | 1 | 0 | 100.0% | 88.9% | 90.0% (59.6% to 98.2%) | 90.0% |
| location | 9 | 0 | 0 | 1 | 0 | 100.0% | 90.0% | 90.0% (59.6% to 98.2%) | 20.0% |
| priority | 8 | 1 | 0 | 1 | 0 | 100.0% | 88.9% | 90.0% (59.6% to 98.2%) | 80.0% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 100.0% | 80.0% | 8 of 10 (80.0%, 49.0% to 94.3%) | 30.0% |
| constraints | n/a | n/a | 10 of 10 (100.0%, 72.2% to 100.0%) | 100.0% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 1 of 2 (50.0%, 9.5% to 90.5%) | 50.0% |
| language: en | 5 of 5 (100.0%, 56.6% to 100.0%) | 100.0% |
| language: fr | 2 of 2 (100.0%, 34.2% to 100.0%) | 100.0% |
| language: it | 1 of 1 (100.0%, 20.7% to 100.0%) | 100.0% |
| difficulty: hard | 9 of 10 (90.0%, 59.6% to 98.2%) | 90.0% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 0 of 10 (0.0%, 0.0% to 27.8%); of those who could submit: 0 of 7 (0.0%, 0.0% to 35.4%). 
- Complete requests that were blocked: 2 of 9 (22.2%, 6.3% to 54.7%). g08, g09
- Blocked although every value was right: 0 of 9 (0.0%, 0.0% to 29.9%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 7 | 0 | 0.0% | 2 of 9 |
| 0.55 | 7 | 0 | 0.0% | 2 of 9 |
| 0.7 | 7 | 0 | 0.0% | 2 of 9 |
| 0.8 | 7 | 0 | 0.0% | 2 of 9 |
| 0.9 | 7 | 0 | 0.0% | 2 of 9 |
| 0.95 | 6 | 0 | 0.0% | 3 of 9 |
| 1 | 6 | 0 | 0.0% | 3 of 9 |

## Confidence

50 values. Expected calibration error 0.002, Brier score 0.000 (always answering the average rate: 0.000).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0.9 to 0.95 | 0.90 | 1 of 1 (100.0%, 20.7% to 100.0%) |
| 1 | 1.00 | 49 of 49 (100.0%, 92.7% to 100.0%) |

## Time and cost

Median 2413 ms, p95 4621 ms, 22 calls, on average 1427 tokens in and 845 out, about $0.00162 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- g08 specifications: list, expected ["sans internet"], got []
- g09 resourceType: missed, expected "klappst", got null
- g09 quantity: missed, expected 60, got null
- g09 budget: missed, expected {"amount":1800,"currency":"EUR","basis":"total"}, got null
- g09 deliveryDate: missed, expected "2027-02-24", got null
- g09 location: missed, expected "Graz", got null
- g09 priority: missed, expected "medium", got null
- g09 specifications: list, expected ["stapelbar"], got []
