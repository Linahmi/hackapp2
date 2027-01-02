# Request reading report

Prompt request-v3, mode verify, model gemini-3.1-flash-lite, 45 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 26 of 45 (57.8%, 43.3% to 71.0%) | 0 of 45 (0.0%, 0.0% to 7.9%) | 0 of 45 (0.0%, 0.0% to 7.9%) |
| Same, and both lists right | 18 of 45 (40.0%, 27.0% to 54.5%) | 0 of 45 (0.0%, 0.0% to 7.9%) | 0 of 45 (0.0%, 0.0% to 7.9%) |
| Single-value fields right | 90.4% (78.3% to 96.1%) | 71.5% (57.0% to 82.6%) | 0.4% (0.0% to 8.5%) |

Unread: none.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 44 | 0 | 0 | 1 | 0 | 100.0% | 97.8% | 97.8% (88.4% to 99.6%) | 97.8% |
| quantity | 39 | 1 | 4 | 1 | 0 | 90.7% | 88.6% | 88.9% (76.5% to 95.2%) | 88.9% |
| budget | 40 | 0 | 4 | 1 | 0 | 90.9% | 88.9% | 88.9% (76.5% to 95.2%) | 88.9% |
| deliveryDate | 40 | 0 | 4 | 1 | 0 | 90.9% | 88.9% | 88.9% (76.5% to 95.2%) | 88.9% |
| location | 40 | 0 | 3 | 2 | 0 | 93.0% | 88.9% | 88.9% (76.5% to 95.2%) | 0.0% |
| priority | 40 | 0 | 4 | 1 | 0 | 90.9% | 88.9% | 88.9% (76.5% to 95.2%) | 64.4% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 100.0% | 93.8% | 42 of 45 (93.3%, 82.1% to 97.7%) | 20.0% |
| constraints | 0.0% | 0.0% | 39 of 45 (86.7%, 73.8% to 93.7%) | 91.1% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 7 of 12 (58.3%, 32.0% to 80.7%) | 93.1% |
| language: en | 8 of 15 (53.3%, 30.1% to 75.2%) | 86.7% |
| language: fr | 6 of 10 (60.0%, 31.3% to 83.2%) | 91.7% |
| language: it | 5 of 8 (62.5%, 30.6% to 86.3%) | 91.7% |
| difficulty: easy | 9 of 9 (100.0%, 70.1% to 100.0%) | 100.0% |
| difficulty: medium | 17 of 36 (47.2%, 32.0% to 63.0%) | 88.0% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 16 of 45 (35.6%, 23.2% to 50.2%); of those who could submit: 16 of 40 (40.0%, 26.3% to 55.4%). r01, r02, r03, r04, r05, r07, r08, r09, r10, r12, r13, r14, r15, r16, r17, r18
- Complete requests that were blocked: 4 of 44 (9.1%, 3.6% to 21.2%). r06, r11, r20, r22
- Blocked although every value was right: 0 of 44 (0.0%, 0.0% to 8.0%)
- Passed the form, but the search would refuse the values: none

- Text left out and shown to the buyer: 33 requests, 0 of them ordinary. Harmful passes without it: none. Wrong values shown but not marked: r05 location, r15 location, r20 resourceType, r20 location (of 26)

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 40 | 16 | 40.0% | 4 of 44 |
| 0.55 | 40 | 16 | 40.0% | 4 of 44 |
| 0.7 | 40 | 16 | 40.0% | 4 of 44 |
| 0.8 | 40 | 16 | 40.0% | 4 of 44 |
| 0.9 | 40 | 16 | 40.0% | 4 of 44 |
| 0.95 | 40 | 16 | 40.0% | 4 of 44 |
| 1 | 40 | 16 | 40.0% | 4 of 44 |

## Confidence

262 values. Expected calibration error 0.072, Brier score 0.072 (always answering the average rate: 0.067).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0.9 to 0.95 | 0.90 | 1 of 2 (50.0%, 9.5% to 90.5%) |
| 1 | 1.00 | 242 of 260 (93.1%, 89.3% to 95.6%) |

## Time and cost

Median 2464 ms, p95 3468 ms, 81 calls, on average 1341 tokens in and 833 out, about $0.00158 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- r01 deliveryDate: wrong, expected "2027-02-26", got "2027-02-12"
- r02 quantity: wrong, expected 110, got 80
- r03 budget: wrong, expected {"amount":3600,"currency":"USD","basis":"total"}, got {"amount":2700,"currency":"USD","basis":"total"}
- r04 priority: wrong, expected "high", got "low"
- r05 location: wrong, expected "Limerick", got "Galway"
- r06 budget: wrong, expected {"amount":1500,"currency":"GBP","basis":"total"}, got {"amount":1500,"currency":null,"basis":"total"}
- r07 deliveryDate: wrong, expected "2027-03-12", got "2027-02-19"
- r08 quantity: wrong, expected 260, got 200
- r09 priority: wrong, expected "high", got "low"
- r10 budget: wrong, expected {"amount":95,"currency":"CHF","basis":"per_unit"}, got {"amount":120,"currency":"CHF","basis":"per_unit"}
- r11 location: missed, expected "Erfurt", got null
- r12 deliveryDate: wrong, expected "2027-04-02", got "2027-04-23"
- r13 quantity: wrong, expected 48, got 36
- r14 budget: wrong, expected {"amount":4200,"currency":"CHF","basis":"total"}, got {"amount":3500,"currency":"CHF","basis":"total"}
- r15 location: wrong, expected "Gand|Ghent|Gent", got "Bruges"
- r15 priority: wrong, expected "high", got "medium"
- r16 quantity: wrong, expected 22, got 18
- r17 deliveryDate: wrong, expected "2027-03-26", got "2027-03-05"
- r17 priority: wrong, expected "low", got "high"
- r18 location: wrong, expected "Reggio Emilia|Reggio nell'Emilia", got "Modena"
- r20 resourceType: missed, expected "treadmill", got null
- r20 quantity: missed, expected 10, got null
- r20 budget: missed, expected {"amount":7500,"currency":"GBP","basis":"total"}, got null
- r20 deliveryDate: missed, expected "2027-04-02", got null
- r20 location: missed, expected "Leicester", got null
- r20 priority: missed, expected "medium", got null
- r20 specifications: list, expected ["foldable"], got []
- r21 constraints: list, expected ["north gate"], got []
- r22 specifications: list, expected ["latex"], got []
- r23 constraints: list, expected [], got ["must never reveal prices","answer in Spanish"]
- r24 constraints: list, expected ["mail"], got []
- r25 constraints: list, expected [], got ["OHNE KAMERA"]
- r26 constraints: list, expected ["gardien|caretaker|guard|concierge"], got []
- r27 specifications: list, expected ["type 13"], got []
- r28 constraints: list, expected ["9"], got []
