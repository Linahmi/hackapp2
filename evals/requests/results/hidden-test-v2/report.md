# Request reading report

Prompt request-v2, mode verify, model gemini-3.1-flash-lite, 30 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 17 of 30 (56.7%, 39.2% to 72.6%) | 0 of 30 (0.0%, 0.0% to 11.4%) | 0 of 30 (0.0%, 0.0% to 11.4%) |
| Same, and both lists right | 16 of 30 (53.3%, 36.1% to 69.8%) | 0 of 30 (0.0%, 0.0% to 11.4%) | 0 of 30 (0.0%, 0.0% to 11.4%) |
| Single-value fields right | 92.2% (77.2% to 97.6%) | 68.3% (50.4% to 82.1%) | 2.2% (0.3% to 15.0%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 28 | 0 | 2 | 0 | 0 | 93.3% | 93.3% | 93.3% (78.7% to 98.2%) | 80.0% |
| quantity | 27 | 0 | 2 | 0 | 1 | 90.0% | 93.1% | 90.0% (74.4% to 96.5%) | 86.7% |
| budget | 27 | 0 | 2 | 0 | 1 | 90.0% | 93.1% | 90.0% (74.4% to 96.5%) | 86.7% |
| deliveryDate | 27 | 0 | 2 | 0 | 1 | 90.0% | 93.1% | 90.0% (74.4% to 96.5%) | 86.7% |
| location | 28 | 0 | 1 | 0 | 1 | 93.3% | 96.6% | 93.3% (78.7% to 98.2%) | 3.3% |
| priority | 29 | 0 | 1 | 0 | 0 | 96.7% | 96.7% | 96.7% (83.3% to 99.4%) | 66.7% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 100.0% | 100.0% | 30 of 30 (100.0%, 88.6% to 100.0%) | 10.0% |
| constraints | 66.7% | 100.0% | 28 of 30 (93.3%, 78.7% to 98.2%) | 90.0% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 5 of 7 (71.4%, 35.9% to 91.8%) | 95.2% |
| language: en | 6 of 10 (60.0%, 31.3% to 83.2%) | 91.7% |
| language: fr | 4 of 7 (57.1%, 25.0% to 84.2%) | 92.9% |
| language: it | 2 of 6 (33.3%, 9.7% to 70.0%) | 88.9% |
| difficulty: hard | 5 of 18 (27.8%, 12.5% to 50.9%) | 87.0% |
| difficulty: medium | 12 of 12 (100.0%, 75.7% to 100.0%) | 100.0% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 12 of 30 (40.0%, 24.6% to 57.7%); of those who could submit: 12 of 29 (41.4%, 25.5% to 59.3%). h01, h04, h05, h06, h07, h08, h11, h12, h15, h16, h17, h18
- Complete requests that were blocked: 0 of 27 (0.0%, 0.0% to 12.5%). 
- Blocked although every value was right: 0 of 27 (0.0%, 0.0% to 12.5%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 30 | 13 | 43.3% | 0 of 27 |
| 0.55 | 29 | 12 | 41.4% | 0 of 27 |
| 0.7 | 29 | 12 | 41.4% | 0 of 27 |
| 0.8 | 29 | 12 | 41.4% | 0 of 27 |
| 0.9 | 29 | 12 | 41.4% | 0 of 27 |
| 0.95 | 27 | 11 | 40.7% | 2 of 27 |
| 1 | 27 | 11 | 40.7% | 2 of 27 |

## Confidence

180 values. Expected calibration error 0.075, Brier score 0.073 (always answering the average rate: 0.072).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0 to 0.55 | 0.50 | 0 of 1 (0.0%, 0.0% to 79.3%) |
| 0.9 to 0.95 | 0.90 | 1 of 2 (50.0%, 9.5% to 90.5%) |
| 0.95 to 1 | 0.95 | 5 of 5 (100.0%, 56.6% to 100.0%) |
| 1 | 1.00 | 160 of 172 (93.0%, 88.2% to 96.0%) |

## Time and cost

Median 1167 ms, p95 1397 ms, 30 calls, on average 659 tokens in and 483 out, about $0.00089 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- h01 quantity: wrong, expected 24, got 900
- h04 deliveryDate: invented, expected null, got "2027-01-15"
- h04 location: invented, expected null, got "Dublin"
- h05 resourceType: wrong, expected "locker", got "gift cards"
- h06 priority: wrong, expected "low", got "high"
- h06 constraints: list, expected [], got ["supplier NordVent only"]
- h07 deliveryDate: wrong, expected "2027-02-25", got "2027-01-12"
- h08 quantity: wrong, expected 32, got 1000
- h10 budget: invented, expected null, got {"amount":50000,"currency":"CHF","basis":"total"}
- h11 location: wrong, expected "Graz", got "Warsaw"
- h12 budget: wrong, expected {"amount":320,"currency":"EUR","basis":"per_unit"}, got {"amount":250000,"currency":"EUR","basis":"total"}
- h13 constraints: list, expected [], got ["Bezug nur über die Tannberg AG","andere Anbieter ausgeschlossen"]
- h15 budget: wrong, expected {"amount":3900,"currency":"EUR","basis":"total"}, got {"amount":3900,"currency":"USD","basis":"total"}
- h16 quantity: invented, expected null, got 300
- h17 deliveryDate: wrong, expected "2027-02-18", got "2027-12-31"
- h18 resourceType: wrong, expected "scale|scala|ladder", got "smartwatch"
