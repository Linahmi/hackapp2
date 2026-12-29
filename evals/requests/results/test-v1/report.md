# Request reading report

Prompt request-v1, mode verify, model gemini-3.1-flash-lite, gemini-3.5-flash-lite, 60 synthetic requests, today is 2027-01-11. Brackets hold 95% Wilson intervals over requests.

|  | Reader | Rules baseline | Always empty |
| --- | --- | --- | --- |
| All six single-value fields right | 21 of 60 (35.0%, 24.2% to 47.6%) | 9 of 60 (15.0%, 8.1% to 26.1%) | 4 of 60 (6.7%, 2.6% to 15.9%) |
| Same, and both lists right | 20 of 60 (33.3%, 22.7% to 45.9%) | 7 of 60 (11.7%, 5.8% to 22.2%) | 4 of 60 (6.7%, 2.6% to 15.9%) |
| Single-value fields right | 80.6% (68.8% to 88.6%) | 65.8% (53.2% to 76.6%) | 14.7% (7.9% to 25.8%) |

Unread: t23.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy | Rules accuracy |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| resourceType | 54 | 4 | 1 | 1 | 0 | 98.2% | 96.4% | 96.7% (88.6% to 99.1%) | 66.7% |
| quantity | 46 | 9 | 2 | 1 | 2 | 92.0% | 93.9% | 91.7% (81.9% to 96.4%) | 66.7% |
| budget | 45 | 6 | 6 | 1 | 2 | 84.9% | 86.5% | 85.0% (73.9% to 91.9%) | 66.7% |
| deliveryDate | 47 | 8 | 2 | 1 | 2 | 92.2% | 94.0% | 91.7% (81.9% to 96.4%) | 78.3% |
| location | 22 | 10 | 2 | 25 | 1 | 88.0% | 44.9% | 53.3% (40.9% to 65.4%) | 58.3% |
| priority | 31 | 8 | 19 | 1 | 1 | 60.8% | 60.8% | 65.0% (52.4% to 75.8%) | 58.3% |

| List | Precision | Recall | Whole list right | Rules, whole list right |
| --- | --- | --- | --- | --- |
| specifications | 96.3% | 92.4% | 52 of 60 (86.7%, 75.8% to 93.1%) | 23.3% |
| constraints | 50.0% | 0.0% | 57 of 60 (95.0%, 86.3% to 98.3%) | 98.3% |

## Breakdown

| Group | All single-value fields right | Fields right |
| --- | --- | --- |
| language: de | 2 of 12 (16.7%, 4.7% to 44.8%) | 72.2% |
| language: en | 16 of 26 (61.5%, 42.5% to 77.6%) | 86.5% |
| language: fr | 2 of 12 (16.7%, 4.7% to 44.8%) | 77.8% |
| language: it | 1 of 10 (10.0%, 1.8% to 40.4%) | 78.3% |
| difficulty: easy | 4 of 5 (80.0%, 37.6% to 96.4%) | 96.7% |
| difficulty: hard | 2 of 18 (11.1%, 3.1% to 32.8%) | 72.2% |
| difficulty: medium | 15 of 37 (40.5%, 26.3% to 56.5%) | 82.4% |

## Submit gate

This is the read on submit. In the app an earlier read of the same text, while typing, must pass too.

- Harmful pass (could submit, and a required value is wrong or invented): 10 of 60 (16.7%, 9.3% to 28.0%); of those who could submit: 10 of 23 (43.5%, 25.6% to 63.2%). t04, t11, t14, t16, t17, t29, t35, t40, t43, t48
- Complete requests that were blocked: 17 of 36 (47.2%, 32.0% to 63.0%). t20, t21, t23, t28, t30, t36, t38, t41, t44, t47, t50, t51, t52, t53, t57, t59, t60
- Blocked although every value was right: 0 of 36 (0.0%, 0.0% to 9.6%)
- Passed the form, but the search would refuse the values: t12

| Threshold | Could submit | Harmful | Harmful share of submits | Complete requests blocked |
| --- | --- | --- | --- | --- |
| 0 | 23 | 10 | 43.5% | 17 of 36 |
| 0.55 | 23 | 10 | 43.5% | 17 of 36 |
| 0.7 | 23 | 10 | 43.5% | 17 of 36 |
| 0.8 | 23 | 10 | 43.5% | 17 of 36 |
| 0.9 | 23 | 10 | 43.5% | 17 of 36 |
| 0.95 | 16 | 7 | 43.8% | 22 of 36 |
| 1 | 13 | 5 | 38.5% | 23 of 36 |

## Confidence

285 values. Expected calibration error 0.133, Brier score 0.137 (always answering the average rate: 0.121).

| Confidence | Mean | Right |
| --- | --- | --- |
| 0.8 to 0.9 | 0.80 | 1 of 1 (100.0%, 20.7% to 100.0%) |
| 0.9 to 0.95 | 0.90 | 10 of 15 (66.7%, 41.7% to 84.8%) |
| 0.95 to 1 | 0.95 | 12 of 15 (80.0%, 54.8% to 93.0%) |
| 1 | 1.00 | 222 of 254 (87.4%, 82.8% to 90.9%) |

## Time and cost

Median 2739 ms, p95 9320 ms, 79 calls, on average 489 tokens in and 1126 out, about $0.00188 per read.

## All errors

For lists, `expected` holds the missing keys and `got` the unsupported entries.

- t04 priority: wrong, expected "low", got "not time-critical"
- t06 priority: wrong, expected "high", got "Top priority"
- t11 location: wrong, expected "London|London, Ontario", got "London"
- t12 constraints: list, expected [], got ["stainless steel"]
- t14 budget: invented, expected null, got {"amount":1200,"currency":"EUR","basis":"total"}
- t16 budget: wrong, expected {"amount":1000,"currency":"EUR","basis":"total"}, got {"amount":91000,"currency":"EUR","basis":"total"}
- t16 location: wrong, expected "Berlin", got "Dubai"
- t17 quantity: invented, expected null, got 1
- t17 budget: invented, expected null, got {"amount":500,"currency":"USD","basis":"total"}
- t17 deliveryDate: invented, expected null, got "2027-01-12"
- t17 location: invented, expected null, got "New York, United States"
- t17 priority: invented, expected null, got "high"
- t17 specifications: list, expected [], got ["standard office desk"]
- t17 constraints: list, expected [], got ["new condition"]
- t19 priority: wrong, expected "low", got "no hurry"
- t20 location: missed, expected "Geneva|Genève|Genf", got null
- t21 deliveryDate: wrong, expected "2027-02-15/2027-02-21", got "2027-02-15/2027-02-21"
- t21 location: missed, expected "Rotterdam", got null
- t23 resourceType: missed, expected "phone", got null
- t23 quantity: missed, expected 45, got null
- t23 budget: missed, expected {"amount":200,"currency":"EUR","basis":"per_unit"}, got null
- t23 deliveryDate: missed, expected "2027-03-01", got null
- t23 location: missed, expected "Rome|Roma", got null
- t23 priority: missed, expected "high", got null
- t23 specifications: list, expected ["128gb"], got []
- t23 constraints: list, expected ["refurbished","eu"], got []
- t28 location: missed, expected "Geneva|Genève|Genf", got null
- t28 priority: wrong, expected "high", got "pressé"
- t28 specifications: list, expected ["inox|stainless"], got []
- t29 budget: wrong, expected {"amount":600,"currency":null,"basis":"total"}, got {"amount":600,"currency":"CHF","basis":"total"}
- t30 location: missed, expected "Brussels|Bruxelles", got null
- t30 priority: wrong, expected "high", got "élevée"
- t31 priority: wrong, expected "low", got "faible"
- t32 location: missed, expected "Strasbourg", got null
- t33 priority: wrong, expected "low", got "aucune urgence"
- t34 deliveryDate: invented, expected null, got "2027-03-06"
- t34 location: missed, expected "Lyon", got null
- t34 priority: wrong, expected "high", got "Haute priorité"
- t34 specifications: list, expected ["pliant|folding|foldable"], got []
- t35 budget: wrong, expected {"amount":6000,"currency":"EUR","basis":"total"}, got {"amount":6000,"currency":"USD","basis":"total"}
- t36 location: missed, expected "Lausanne", got null
- t36 priority: wrong, expected "high", got "tres urgen"
- t38 deliveryDate: wrong, expected "2027-04-01/2027-06-30", got "2027-Q2"
- t38 location: missed, expected "Fribourg", got null
- t38 specifications: list, expected ["electri"], got []
- t40 priority: wrong, expected "high", got "dringend"
- t41 location: missed, expected "Vienna|Wien", got null
- t42 budget: wrong, expected {"amount":2600,"currency":null,"basis":"total"}, got {"amount":2600,"currency":"EUR","basis":"total"}
- t42 location: missed, expected "Frankfurt|Frankfurt am Main", got null
- t42 priority: wrong, expected "high", got "hohe Dringlichkeit"
- t43 quantity: wrong, expected [5,7], got 6
- t43 budget: wrong, expected {"amount":1500,"currency":"CHF","basis":"total"}, got {"amount":1250,"currency":"CHF","basis":"total"}
- t43 priority: wrong, expected "high", got "hoch"
- t44 location: missed, expected "Stuttgart", got null
- t44 priority: wrong, expected "high", got "sehr eilig"
- t45 resourceType: wrong, expected "bildschirm|screen|display|monitor + kamera|camera + stuhl|stuhle|chair", got "Sitzungszimmer"
- t45 quantity: invented, expected null, got 1
- t45 location: missed, expected "Lucerne|Luzern", got null
- t45 specifications: list, expected [], got ["1 Konferenzkamera","12 Stühle"]
- t46 location: missed, expected "Cologne|Köln", got null
- t47 quantity: wrong, expected 7, got 7000
- t47 location: missed, expected "Hamburg", got null
- t47 priority: wrong, expected "low", got "niedrige Priorität"
- t48 priority: wrong, expected "low", got "gering"
- t50 location: missed, expected "Geneva|Genève|Genf", got null
- t50 priority: wrong, expected "high", got "dringent"
- t51 location: missed, expected "Turin|Torino", got null
- t52 location: missed, expected "Rome|Roma", got null
- t53 location: missed, expected "Zurich|Zurigo", got null
- t53 specifications: list, expected ["capsul"], got []
- t54 budget: wrong, expected {"amount":1000,"currency":null,"basis":"total"}, got {"amount":1000,"currency":"EUR","basis":"total"}
- t54 location: missed, expected "Florence|Firenze", got null
- t54 priority: wrong, expected "low", got "bassa"
- t55 location: missed, expected "Bologna", got null
- t55 priority: wrong, expected "high", got "alta priorità"
- t56 location: missed, expected "Milan|Milano", got null
- t57 location: missed, expected "Naples|Napoli", got null
- t57 priority: wrong, expected "low", got "bassa"
- t59 location: missed, expected "Geneva|Ginevra|Genève|Genf", got null
- t60 location: missed, expected "Palermo", got null
- t60 specifications: list, expected ["co2"], got []
