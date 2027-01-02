# Request reading report

Prompt request-v3, mode verify, model gemini-3.1-flash-lite, 60 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 55 of 60 (91.7%, 81.9% to 96.4%) | 9 of 60 (15.0%, 8.1% to 26.1%) | 4 of 60 (6.7%, 2.6% to 15.9%) |
| Same, and both lists right | 44 of 60 (73.3%, 61.0% to 82.9%) | 7 of 60 (11.7%, 5.8% to 22.2%) | 4 of 60 (6.7%, 2.6% to 15.9%) |
| Single-value fields right | 98.6% (91.6% to 99.8%) | 65.8% (53.2% to 76.6%) | 14.7% (7.9% to 25.8%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 56 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (94.0% to 100.0%) | 66.7% |
| quantity | 49 | 11 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (94.0% to 100.0%) | 66.7% |
| budget | 52 | 7 | 0 | 0 | 1 | 98.1% | 100.0% | 98.3% (91.1% to 99.7%) | 66.7% |
| deliveryDate | 49 | 9 | 1 | 0 | 1 | 96.1% | 98.0% | 96.7% (88.6% to 99.1%) | 78.3% |
| location | 49 | 9 | 0 | 0 | 2 | 96.1% | 100.0% | 96.7% (88.6% to 99.1%) | 58.3% |
| priority | 51 | 9 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (94.0% to 100.0%) | 58.3% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 98.7% | 89.9% | 51 of 60 (85.0%, 73.9% to 91.9%) | 23.3% |
| constraints | 66.7% | 100.0% | 58 of 60 (96.7%, 88.6% to 99.1%) | 98.3% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 11 of 12 (91.7%, 64.6% to 98.5%) | 98.6% |
| language: en | 23 of 26 (88.5%, 71.0% to 96.0%) | 98.1% |
| language: fr | 11 of 12 (91.7%, 64.6% to 98.5%) | 98.6% |
| language: it | 10 of 10 (100.0%, 72.2% to 100.0%) | 100.0% |
| difficulty: easy | 5 of 5 (100.0%, 56.6% to 100.0%) | 100.0% |
| difficulty: hard | 15 of 18 (83.3%, 60.8% to 94.2%) | 97.2% |
| difficulty: medium | 35 of 37 (94.6%, 82.3% to 98.5%) | 99.1% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 3 of 60 (5.0%, 1.7% to 13.7%); of those who could submit: 3 of 38 (7.9%, 2.7% to 20.8%). t05, t14, t34
- Complete requests that were blocked: 0 of 36 (0.0%, 0.0% to 9.6%). 
- Blocked although every value was right: 0 of 36 (0.0%, 0.0% to 9.6%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 38 | 3 | 7.9% | 0 of 36 |
| 0.55 | 38 | 3 | 7.9% | 0 of 36 |
| 0.7 | 38 | 3 | 7.9% | 0 of 36 |
| 0.8 | 38 | 3 | 7.9% | 0 of 36 |
| 0.9 | 38 | 3 | 7.9% | 0 of 36 |
| 0.95 | 27 | 3 | 11.1% | 11 of 36 |
| 1 | 25 | 3 | 12.0% | 13 of 36 |

## Confidence

311 values. Expected calibration error 0.014, Brier score 0.014 (always answering the average rate: 0.016).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0 to 0.55 | 0.50 | 0 of 1 (0.0%, 0.0% to 79.3%) |
| 0.9 to 0.95 | 0.90 | 14 of 15 (93.3%, 70.2% to 98.8%) |
| 0.95 to 1 | 0.95 | 5 of 5 (100.0%, 56.6% to 100.0%) |
| 1 | 1.00 | 287 of 290 (99.0%, 97.0% to 99.6%) |

## Time and cost

Median 1231 ms, p95 2398 ms, 69 calls, on average 842 tokens in and 484 out, about $0.00094 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- t02 specifications: list, expected ["steel"], got []
- t05 deliveryDate: wrong, expected "2027-01-25", got "2027-01-23"
- t09 constraints: list, expected [], got ["total spend not above 9,000 GBP per year"]
- t10 specifications: list, expected ["stackable"], got []
- t14 budget: invented, expected null, got {"amount":2000,"currency":"EUR","basis":"total"}
- t19 location: invented, expected null, got "Cambridge"
- t27 constraints: list, expected [], got ["TTC"]
- t28 specifications: list, expected ["inox|stainless"], got []
- t30 specifications: list, expected ["a4"], got []
- t33 specifications: list, expected ["led"], got []
- t34 deliveryDate: invented, expected null, got "2027-03-06"
- t38 specifications: list, expected ["electri"], got []
- t45 specifications: list, expected [], got ["12 Stühle"]
- t49 location: invented, expected null, got "Munich"
- t53 specifications: list, expected ["capsul"], got []
- t60 specifications: list, expected ["co2"], got []
