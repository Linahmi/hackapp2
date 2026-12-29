# Request reading report

Prompt request-v2, mode verify, model gemini-3.1-flash-lite, 60 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 49 of 60 (81.7%, 70.1% to 89.4%) | 9 of 60 (15.0%, 8.1% to 26.1%) | 4 of 60 (6.7%, 2.6% to 15.9%) |
| Same, and both lists right | 42 of 60 (70.0%, 57.5% to 80.1%) | 7 of 60 (11.7%, 5.8% to 22.2%) | 4 of 60 (6.7%, 2.6% to 15.9%) |
| Single-value fields right | 95.6% (87.1% to 98.6%) | 65.8% (53.2% to 76.6%) | 14.7% (7.9% to 25.8%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 56 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% (94.0% to 100.0%) | 66.7% |
| quantity | 47 | 10 | 1 | 1 | 1 | 95.9% | 95.9% | 95.0% (86.3% to 98.3%) | 66.7% |
| budget | 50 | 6 | 2 | 0 | 2 | 92.6% | 96.2% | 93.3% (84.1% to 97.4%) | 66.7% |
| deliveryDate | 48 | 8 | 2 | 0 | 2 | 92.3% | 96.0% | 93.3% (84.1% to 97.4%) | 78.3% |
| location | 48 | 8 | 1 | 0 | 3 | 92.3% | 98.0% | 93.3% (84.1% to 97.4%) | 58.3% |
| priority | 51 | 8 | 0 | 0 | 1 | 98.1% | 100.0% | 98.3% (91.1% to 99.7%) | 58.3% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 97.6% | 93.7% | 53 of 60 (88.3%, 77.8% to 94.2%) | 23.3% |
| constraints | 62.5% | 100.0% | 57 of 60 (95.0%, 86.3% to 98.3%) | 98.3% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 10 of 12 (83.3%, 55.2% to 95.3%) | 97.2% |
| language: en | 20 of 26 (76.9%, 57.9% to 89.0%) | 92.9% |
| language: fr | 9 of 12 (75.0%, 46.8% to 91.1%) | 95.8% |
| language: it | 10 of 10 (100.0%, 72.2% to 100.0%) | 100.0% |
| difficulty: easy | 5 of 5 (100.0%, 56.6% to 100.0%) | 100.0% |
| difficulty: hard | 9 of 18 (50.0%, 29.0% to 71.0%) | 87.0% |
| difficulty: medium | 35 of 37 (94.6%, 82.3% to 98.5%) | 99.1% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 6 of 60 (10.0%, 4.7% to 20.1%); of those who could submit: 6 of 37 (16.2%, 7.7% to 31.1%). t05, t14, t16, t34, t35, t47
- Complete requests that were blocked: 1 of 36 (2.8%, 0.5% to 14.2%). t13
- Blocked although every value was right: 0 of 36 (0.0%, 0.0% to 9.6%)
- Passed the form, but the search would refuse the values: none

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 37 | 6 | 16.2% | 1 of 36 |
| 0.55 | 37 | 6 | 16.2% | 1 of 36 |
| 0.7 | 37 | 6 | 16.2% | 1 of 36 |
| 0.8 | 37 | 6 | 16.2% | 1 of 36 |
| 0.9 | 36 | 6 | 16.7% | 2 of 36 |
| 0.95 | 25 | 4 | 16.0% | 13 of 36 |
| 1 | 21 | 3 | 14.3% | 17 of 36 |

## Confidence

315 values. Expected calibration error 0.024, Brier score 0.028 (always answering the average rate: 0.045).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0 to 0.55 | 0.17 | 0 of 6 (0.0%, 0.0% to 39.0%) |
| 0.8 to 0.9 | 0.80 | 1 of 1 (100.0%, 20.7% to 100.0%) |
| 0.9 to 0.95 | 0.90 | 17 of 20 (85.0%, 64.0% to 94.8%) |
| 0.95 to 1 | 0.95 | 11 of 13 (84.6%, 57.8% to 95.7%) |
| 1 | 1.00 | 271 of 275 (98.5%, 96.3% to 99.4%) |

## Time and cost

Median 1446 ms, p95 2171 ms, 68 calls, on average 626 tokens in and 428 out, about $0.00080 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- t04 specifications: list, expected [], got ["tote bags"]
- t05 deliveryDate: wrong, expected "2027-01-25", got "2027-01-26"
- t09 constraints: list, expected [], got ["total spend not above 9,000 GBP per year"]
- t12 constraints: list, expected [], got ["stainless steel"]
- t13 quantity: missed, expected 16, got null
- t14 budget: invented, expected null, got {"amount":1200,"currency":"EUR","basis":"total"}
- t16 budget: wrong, expected {"amount":1000,"currency":"EUR","basis":"total"}, got {"amount":90000,"currency":"EUR","basis":"total"}
- t16 location: wrong, expected "Berlin", got "Dubai"
- t17 quantity: invented, expected null, got 1
- t17 budget: invented, expected null, got {"amount":500,"currency":null,"basis":"total"}
- t17 deliveryDate: invented, expected null, got "2027-01-11"
- t17 location: invented, expected null, got "New York"
- t17 priority: invented, expected null, got "medium"
- t17 specifications: list, expected [], got ["standard office desk"]
- t17 constraints: list, expected [], got ["new"]
- t19 location: invented, expected null, got "Cambridge"
- t28 specifications: list, expected ["inox|stainless"], got []
- t29 deliveryDate: wrong, expected "2027-01-15|2027-01-14", got "2027-01-16"
- t34 deliveryDate: invented, expected null, got "2027-03-06"
- t34 specifications: list, expected ["pliant|folding|foldable"], got []
- t35 budget: wrong, expected {"amount":6000,"currency":"EUR","basis":"total"}, got {"amount":6000,"currency":"USD","basis":"total"}
- t38 specifications: list, expected ["electri"], got []
- t47 quantity: wrong, expected 7, got 7000
- t49 location: invented, expected null, got "Munich"
- t53 specifications: list, expected ["capsul"], got []
- t60 specifications: list, expected ["co2"], got []

## Compared with request-v1

All single-value fields right: 21 before, 49 now (sign test p < 0.001).

- Fixed: t04, t06, t11, t20, t21, t23, t28, t30, t31, t32, t33, t36, t38, t40, t41, t42, t43, t44, t45, t46, t48, t50, t51, t52, t53, t54, t55, t56, t57, t59, t60
- Broken: t05, t13, t49
