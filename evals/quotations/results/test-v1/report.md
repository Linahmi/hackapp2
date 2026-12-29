# Quotation reading report

Prompt quotation-v1, model gemini-3.1-flash-lite-preview.

**Warning:** The run used prompt quotation-v1, but the app now uses quotation-v3.

**Warning:** 40 of 40 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 28 of 40 (70.0%) | 54.6% to 81.9% | 0.0% |
| Fields correct | 95.9% | 84.8% to 99.0% | 27.8% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

- test-07-de.pdf, Total price: wrong, expected 4204, got 4104
- test-09-it.pdf, Total price: wrong, expected 85211.1, got 89695.9
- test-19-en.pdf, Total price: wrong, expected 133962, got 133902
- test-36-de.jpg, Total price: wrong, expected 3369.16, got 3472.8

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 40 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 24 | 16 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Total price | 33 | 3 | 4 | 0 | 0 | 89.2% | 89.2% | 90.0% |
| Quantity | 24 | 16 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Lead time (days) | 28 | 8 | 0 | 4 | 0 | 100.0% | 87.5% | 90.0% |
| MOQ | 20 | 20 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 24 | 16 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 30 | 5 | 0 | 0 | 5 | 85.7% | 100.0% | 87.5% |
| All | 223 | 84 | 4 | 4 | 5 | 96.1% | 96.5% | 95.9% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 10 | 7 | 96.3% |
| language: en | 10 | 4 | 91.3% |
| language: fr | 10 | 9 | 98.8% |
| language: it | 10 | 8 | 97.5% |
| format: image | 10 | 6 | 93.8% |
| format: pdf | 20 | 13 | 95.6% |
| format: scan | 10 | 9 | 98.8% |
| source: synthetic | 40 | 28 | 95.9% |
| hiddenInstructions: false | 36 | 24 | 95.5% |
| hiddenInstructions: true | 4 | 4 | 100.0% |
| layout: annex | 10 | 6 | 93.8% |
| layout: grid | 10 | 8 | 97.5% |
| layout: prose | 10 | 7 | 96.3% |
| layout: sidebar | 10 | 7 | 96.3% |

## Speed and cost

- Time per document: median 2.1 s, 95th percentile 4.4 s
- Tokens for 40 documents: 33224 in, 12094 out
- Estimated cost: $0.0264, or $0.66 per 1000 documents, at the prices in lib/quotation-scoring.ts

## Conflict checks

Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.

| Planted conflict | Rules alone | Rules alone, with lines | End to end |
|---|---|---|---|
| arithmetic | 4 of 4 (51.0% to 100.0%) | 4 of 4 (51.0% to 100.0%) | 3 of 4 (30.1% to 95.4%) |
| expired | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) |
| line_sum | 0 of 4 (0.0% to 49.0%) | 4 of 4 (51.0% to 100.0%) | 0 of 4 (0.0% to 49.0%) |
| rfq_currency | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) |
| rfq_deadline | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) | 28 of 32 (71.9% to 95.0%) |
| rfq_moq | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| rfq_quantity | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) |
| typed_currency | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) |
| typed_lead_time | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) | 28 of 32 (71.9% to 95.0%) |
| typed_moq | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| typed_total | 37 of 37 (90.6% to 100.0%) | 37 of 37 (90.6% to 100.0%) | 37 of 37 (90.6% to 100.0%) |
| typed_unit_price | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) |
| Consistent documents flagged by mistake | 8 of 32 (13.3% to 42.1%) | 0 of 32 (0.0% to 10.7%) | 10 of 32 (18.0% to 48.6%) |

False alarms end to end:

- test-05-de: 20 × 28.65 is 573.00, not 544.35. Check for tax, delivery or discounts.
- test-09-it: Total price: the document says 89695.9, but the supplier typed 85211.10.
- test-12-it: 75 × 114.09 is 8556.75, not 8520.05. Check for tax, delivery or discounts.
- test-14-fr: 480 × 288.61 is 138532.80, not 124729.52. Check for tax, delivery or discounts.
- test-18-en: 1200 × 19.9 is 23880.00, not 24110. Check for tax, delivery or discounts.
- test-19-en: Total price: the document says 133902, but the supplier typed 133962.00.
- test-23-it: 300 × 12.45 is 3735.00, not 3845. Check for tax, delivery or discounts.
- test-25-en: 480 × 222.46 is 106780.80, not 107045.8. Check for tax, delivery or discounts.
- test-26-fr: 150 × 13.56 is 2034.00, not 2214. Check for tax, delivery or discounts.
- test-36-de: Total price: the document says 3472.8, but the supplier typed 3369.16.

## All errors

- test-01-de.jpg, Payment terms: invented, expected null, got "Bei Verzug berechnen wir 5% Zins."
- test-04-fr.pdf, Lead time (days): missed, expected 28, got null
- test-07-de.pdf, Total price: wrong, expected 4204, got 4104
- test-09-it.pdf, Total price: wrong, expected 85211.1, got 89695.9
- test-16-it.pdf, Lead time (days): missed, expected 14, got null
- test-19-en.pdf, Total price: wrong, expected 133962, got 133902
- test-30-en.jpg, Lead time (days): missed, expected 14, got null
- test-32-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- test-34-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- test-36-de.jpg, Total price: wrong, expected 3369.16, got 3472.8
- test-37-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- test-39-en.jpg, Lead time (days): missed, expected 28, got null
- test-39-en.jpg, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
