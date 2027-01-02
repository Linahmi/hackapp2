# Request reading report

Prompt request-v3, mode verify, model gemini-3.1-flash-lite, 30 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 28 of 30 (93.3%, 78.7% to 98.2%) | 0 of 30 (0.0%, 0.0% to 11.4%) | 0 of 30 (0.0%, 0.0% to 11.4%) |
| Same, and both lists right | 26 of 30 (86.7%, 70.3% to 94.7%) | 0 of 30 (0.0%, 0.0% to 11.4%) | 0 of 30 (0.0%, 0.0% to 11.4%) |
| Single-value fields right | 98.3% (85.9% to 99.8%) | 68.3% (50.4% to 82.1%) | 2.2% (0.3% to 15.0%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 30 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (88.6% to 100.0%) | 80.0% |
| quantity | 29 | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (88.6% to 100.0%) | 86.7% |
| budget | 29 | 1 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (88.6% to 100.0%) | 86.7% |
| deliveryDate | 28 | 1 | 1 | 0 | 0 | 96.6% | 96.6% | 96.7% (83.3% to 99.4%) | 86.7% |
| location | 28 | 1 | 0 | 1 | 0 | 100.0% | 96.6% | 96.7% (83.3% to 99.4%) | 3.3% |
| priority | 29 | 0 | 1 | 0 | 0 | 96.7% | 96.7% | 96.7% (83.3% to 99.4%) | 66.7% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 100.0% | 100.0% | 30 of 30 (100.0%, 88.6% to 100.0%) | 10.0% |
| constraints | 100.0% | 33.3% | 28 of 30 (93.3%, 78.7% to 98.2%) | 90.0% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 7 of 7 (100.0%, 64.6% to 100.0%) | 100.0% |
| language: en | 9 of 10 (90.0%, 59.6% to 98.2%) | 98.3% |
| language: fr | 7 of 7 (100.0%, 64.6% to 100.0%) | 100.0% |
| language: it | 5 of 6 (83.3%, 43.6% to 97.0%) | 94.4% |
| difficulty: hard | 18 of 18 (100.0%, 82.4% to 100.0%) | 100.0% |
| difficulty: medium | 10 of 12 (83.3%, 55.2% to 95.3%) | 95.8% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 1 of 30 (3.3%, 0.6% to 16.7%); of those who could submit: 1 of 26 (3.8%, 0.7% to 18.9%). h30
- Complete requests that were blocked: 1 of 27 (3.7%, 0.7% to 18.3%). h22
- Blocked although every value was right: 0 of 27 (0.0%, 0.0% to 12.5%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 26 | 1 | 3.8% | 1 of 27 |
| 0.55 | 26 | 1 | 3.8% | 1 of 27 |
| 0.7 | 26 | 1 | 3.8% | 1 of 27 |
| 0.8 | 26 | 1 | 3.8% | 1 of 27 |
| 0.9 | 26 | 1 | 3.8% | 1 of 27 |
| 0.95 | 26 | 1 | 3.8% | 1 of 27 |
| 1 | 26 | 1 | 3.8% | 1 of 27 |

## Confidence

175 values. Expected calibration error 0.011, Brier score 0.011 (always answering the average rate: 0.011).

| Confidence | Mean | Right |
| --- | --- | --- |
| 1 | 1.00 | 173 of 175 (98.9%, 95.9% to 99.7%) |

## Time and cost

Median 2479 ms, p95 4030 ms, 61 calls, on average 1450 tokens in and 929 out, about $0.00176 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- h21 constraints: list, expected ["tail lift"], got []
- h22 location: missed, expected "Leeds", got null
- h29 constraints: list, expected ["telefon|phone|call"], got []
- h30 deliveryDate: wrong, expected "2027-03-05", got "2027-02-26"
- h30 priority: wrong, expected "high", got "low"
