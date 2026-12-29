# Quotation reading report

Prompt quotation-v1, model gemini-2.5-flash-lite, gemini-3.1-flash-lite-preview.

**Warning:** The run used prompt quotation-v1, but the app now uses quotation-v3.

**Warning:** More than one model answered, because the first one failed on some documents.

**Warning:** 20 of 20 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 12 of 20 (60.0%) | 38.7% to 78.1% | 0.0% |
| Fields correct | 93.1% | 73.9% to 98.5% | 28.1% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

- dev-02-fr.pdf, Total price: wrong, expected 3135.2, got 2925.2
- dev-03-fr.pdf, Total price: wrong, expected 44540.25, got 44405.25
- dev-05-en.jpg, Total price: wrong, expected 854.38, got 1025.26
- dev-09-it.pdf, Total price: wrong, expected 938.91, got 803
- dev-12-it.pdf, Total price: wrong, expected 14541.54, got 14795.4
- dev-18-fr.jpg, Total price: wrong, expected 12897.4, got 13392
- dev-19-it.pdf, Currency: wrong, expected "EUR", got "JPY"
- dev-19-it.pdf, Quantity: wrong, expected 25, got 9999

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 19 | 0 | 1 | 0 | 0 | 95.0% | 95.0% | 95.0% |
| Unit price | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Total price | 12 | 2 | 6 | 0 | 0 | 66.7% | 66.7% | 70.0% |
| Quantity | 11 | 8 | 1 | 0 | 0 | 91.7% | 91.7% | 95.0% |
| Lead time (days) | 14 | 3 | 0 | 2 | 1 | 93.3% | 87.5% | 85.0% |
| MOQ | 10 | 10 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 15 | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| All | 105 | 44 | 8 | 2 | 1 | 92.1% | 91.3% | 93.1% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 5 | 4 | 97.5% |
| language: en | 5 | 4 | 97.5% |
| language: fr | 5 | 2 | 87.5% |
| language: it | 5 | 2 | 90.0% |
| format: image | 5 | 3 | 95.0% |
| format: pdf | 10 | 6 | 92.5% |
| format: scan | 5 | 3 | 92.5% |
| source: synthetic | 20 | 12 | 93.1% |
| hiddenInstructions: false | 18 | 11 | 93.8% |
| hiddenInstructions: true | 2 | 1 | 87.5% |
| layout: letter | 7 | 6 | 98.2% |
| layout: table | 7 | 4 | 92.9% |
| layout: twoPages | 6 | 2 | 87.5% |

## Speed and cost

- Time per document: median 1.6 s, 95th percentile 4.3 s
- Tokens for 20 documents: 16376 in, 6057 out
- Estimated cost: $0.0128, or $0.64 per 1000 documents, at the prices in lib/quotation-scoring.ts

## Conflict checks

Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.

| Planted conflict | Rules alone | Rules alone, with lines | End to end |
|---|---|---|---|
| arithmetic | 2 of 2 (34.2% to 100.0%) | 2 of 2 (34.2% to 100.0%) | 1 of 2 (9.5% to 90.5%) |
| expired | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| line_sum | 0 of 2 (0.0% to 65.8%) | 2 of 2 (34.2% to 100.0%) | 0 of 2 (0.0% to 65.8%) |
| rfq_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| rfq_deadline | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 14 of 16 (64.0% to 96.5%) |
| rfq_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) |
| rfq_quantity | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| typed_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| typed_lead_time | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 14 of 16 (64.0% to 96.5%) |
| typed_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) |
| typed_total | 18 of 18 (82.4% to 100.0%) | 18 of 18 (82.4% to 100.0%) | 18 of 18 (82.4% to 100.0%) |
| typed_unit_price | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| Consistent documents flagged by mistake | 5 of 16 (14.2% to 55.6%) | 0 of 16 (0.0% to 19.4%) | 8 of 16 (28.0% to 72.0%) |

False alarms end to end:

- dev-02-fr: Total price: the document says 2925.2, but the supplier typed 3135.20.
- dev-03-fr: Total price: the document says 44405.25, but the supplier typed 44540.25.
- dev-04-de: 60 × 152.49 is 9149.40, not 8234.46. Check for tax, delivery or discounts.
- dev-05-en: Total price: the document says 1025.26, but the supplier typed 854.38.
- dev-05-en: 60 × 14.68 is 880.80, not 1025.26. Check for tax, delivery or discounts.
- dev-12-it: Total price: the document says 14795.4, but the supplier typed 14541.54.
- dev-17-de: 250 × 95.6 is 23900.00, not 23965. Check for tax, delivery or discounts.
- dev-18-fr: Total price: the document says 13392, but the supplier typed 12897.40.
- dev-19-it: Currency: the document says JPY, but the supplier typed EUR.
- dev-19-it: 9999 × 210.16 is 2101389.84, not 5254. Check for tax, delivery or discounts.
- dev-19-it: The document quotes 9999 units, but the RFQ asked for 25.
- dev-19-it: The document is in JPY, but the RFQ budget is in EUR.

## All errors

- dev-02-fr.pdf, Total price: wrong, expected 3135.2, got 2925.2
- dev-02-fr.pdf, Lead time (days): missed, expected 28, got null
- dev-03-fr.pdf, Total price: wrong, expected 44540.25, got 44405.25
- dev-03-fr.pdf, Lead time (days): missed, expected 28, got null
- dev-05-en.jpg, Total price: wrong, expected 854.38, got 1025.26
- dev-09-it.pdf, Total price: wrong, expected 938.91, got 803
- dev-12-it.pdf, Total price: wrong, expected 14541.54, got 14795.4
- dev-14-de.pdf, Lead time (days): invented, expected null, got 5
- dev-18-fr.jpg, Total price: wrong, expected 12897.4, got 13392
- dev-19-it.pdf, Currency: wrong, expected "EUR", got "JPY"
- dev-19-it.pdf, Quantity: wrong, expected 25, got 9999
