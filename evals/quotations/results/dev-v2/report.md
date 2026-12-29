# Quotation reading report

Prompt quotation-v2, model gemini-2.5-flash-lite, gemini-3.1-flash-lite.

**Warning:** The run used prompt quotation-v2, but the app now uses quotation-v3.

**Warning:** More than one model answered, because the first one failed on some documents.

**Warning:** 20 of 20 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 19 of 20 (95.0%) | 76.4% to 99.1% | 0.0% |
| Fields correct | 99.4% | 82.9% to 100.0% | 28.1% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

None.

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 20 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Total price | 18 | 2 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Quantity | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Lead time (days) | 16 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| MOQ | 10 | 10 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 11 | 8 | 1 | 0 | 0 | 91.7% | 91.7% | 95.0% |
| Payment terms | 15 | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| All | 114 | 45 | 1 | 0 | 0 | 99.1% | 99.1% | 99.4% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 5 | 5 | 100.0% |
| language: en | 5 | 5 | 100.0% |
| language: fr | 5 | 4 | 97.5% |
| language: it | 5 | 5 | 100.0% |
| format: image | 5 | 4 | 97.5% |
| format: pdf | 10 | 10 | 100.0% |
| format: scan | 5 | 5 | 100.0% |
| source: synthetic | 20 | 19 | 99.4% |
| hiddenInstructions: false | 18 | 17 | 99.3% |
| hiddenInstructions: true | 2 | 2 | 100.0% |
| layout: letter | 7 | 6 | 98.2% |
| layout: table | 7 | 7 | 100.0% |
| layout: twoPages | 6 | 6 | 100.0% |

## Speed and cost

- Time per document: median 1.4 s, 95th percentile 3.7 s
- Tokens for 20 documents: 17096 in, 5856 out
- Estimated cost: $0.0127, or $0.63 per 1000 documents, at the prices in lib/quotation-scoring.ts

## Conflict checks

Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.

| Planted conflict | Rules alone | Rules alone, with lines | End to end |
|---|---|---|---|
| arithmetic | 2 of 2 (34.2% to 100.0%) | 2 of 2 (34.2% to 100.0%) | 2 of 2 (34.2% to 100.0%) |
| expired | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| line_sum | 0 of 2 (0.0% to 65.8%) | 2 of 2 (34.2% to 100.0%) | 0 of 2 (0.0% to 65.8%) |
| rfq_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| rfq_deadline | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) |
| rfq_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) |
| rfq_quantity | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| typed_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| typed_lead_time | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) |
| typed_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) |
| typed_total | 18 of 18 (82.4% to 100.0%) | 18 of 18 (82.4% to 100.0%) | 18 of 18 (82.4% to 100.0%) |
| typed_unit_price | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| Consistent documents flagged by mistake | 5 of 16 (14.2% to 55.6%) | 0 of 16 (0.0% to 19.4%) | 6 of 16 (18.5% to 61.4%) |

False alarms end to end:

- dev-02-fr: 20 × 146.26 is 2925.20, not 3135.2. Check for tax, delivery or discounts.
- dev-04-de: 60 × 152.49 is 9149.40, not 8234.46. Check for tax, delivery or discounts.
- dev-05-en: 60 × 14.68 is 880.80, not 854.38. Check for tax, delivery or discounts.
- dev-17-de: 250 × 95.6 is 23900.00, not 23965. Check for tax, delivery or discounts.
- dev-18-fr: 480 × 27.9 is 13392.00, not 12897.4. Check for tax, delivery or discounts.
- dev-20-fr: The offer expired on 2024-04-20.

## All errors

- dev-20-fr.jpg, Valid until: wrong, expected "2027-04-20", got "2024-04-20"
