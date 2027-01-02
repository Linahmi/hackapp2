# Request reading report

Prompt request-v3, mode verify, model gemini-3.1-flash-lite, 30 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 26 of 30 (86.7%, 70.3% to 94.7%) | 16 of 30 (53.3%, 36.1% to 69.8%) | 1 of 30 (3.3%, 0.6% to 16.7%) |
| Same, and both lists right | 26 of 30 (86.7%, 70.3% to 94.7%) | 8 of 30 (26.7%, 14.2% to 44.4%) | 1 of 30 (3.3%, 0.6% to 16.7%) |
| Single-value fields right | 97.8% (85.0% to 99.7%) | 88.3% (72.3% to 95.6%) | 13.3% (5.3% to 29.7%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 28 | 1 | 1 | 0 | 0 | 96.6% | 96.6% | 96.7% (83.3% to 99.4%) | 90.0% |
| quantity | 22 | 6 | 0 | 1 | 1 | 95.7% | 95.7% | 93.3% (78.7% to 98.2%) | 90.0% |
| budget | 26 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (88.6% to 100.0%) | 100.0% |
| deliveryDate | 25 | 4 | 1 | 0 | 0 | 96.2% | 96.2% | 96.7% (83.3% to 99.4%) | 90.0% |
| location | 26 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (88.6% to 100.0%) | 60.0% |
| priority | 26 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (88.6% to 100.0%) | 100.0% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 100.0% | 100.0% | 30 of 30 (100.0%, 88.6% to 100.0%) | 46.7% |
| constraints | n/a | n/a | 30 of 30 (100.0%, 88.6% to 100.0%) | 100.0% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 5 of 6 (83.3%, 43.6% to 97.0%) | 97.2% |
| language: en | 12 of 14 (85.7%, 60.1% to 96.0%) | 97.6% |
| language: fr | 6 of 6 (100.0%, 61.0% to 100.0%) | 100.0% |
| language: it | 3 of 4 (75.0%, 30.1% to 95.4%) | 95.8% |
| difficulty: easy | 7 of 7 (100.0%, 64.6% to 100.0%) | 100.0% |
| difficulty: hard | 4 of 6 (66.7%, 30.0% to 90.3%) | 94.4% |
| difficulty: medium | 15 of 17 (88.2%, 65.7% to 96.7%) | 98.0% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 3 of 30 (10.0%, 3.5% to 25.6%); of those who could submit: 3 of 20 (15.0%, 5.2% to 36.0%). d06, d10, d22
- Complete requests that were blocked: 1 of 20 (5.0%, 0.9% to 23.6%). d30
- Blocked although every value was right: 0 of 20 (0.0%, 0.0% to 16.1%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 20 | 3 | 15.0% | 1 of 20 |
| 0.55 | 20 | 3 | 15.0% | 1 of 20 |
| 0.7 | 20 | 3 | 15.0% | 1 of 20 |
| 0.8 | 20 | 3 | 15.0% | 1 of 20 |
| 0.9 | 20 | 3 | 15.0% | 1 of 20 |
| 0.95 | 14 | 3 | 21.4% | 7 of 20 |
| 1 | 14 | 3 | 21.4% | 7 of 20 |

## Confidence

156 values. Expected calibration error 0.027, Brier score 0.020 (always answering the average rate: 0.019).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0.9 to 0.95 | 0.90 | 10 of 10 (100.0%, 72.2% to 100.0%) |
| 0.95 to 1 | 0.95 | 3 of 3 (100.0%, 43.8% to 100.0%) |
| 1 | 1.00 | 140 of 143 (97.9%, 94.0% to 99.3%) |

## Time and cost

Median 1136 ms, p95 2693 ms, 37 calls, on average 775 tokens in and 447 out, about $0.00086 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- d06 resourceType: wrong, expected "chair", got "ergnomic chiars"
- d10 quantity: invented, expected null, got 45
- d22 deliveryDate: wrong, expected "2027-02-22/2027-02-28", got "2027-02-21"
- d30 quantity: missed, expected 15, got null
