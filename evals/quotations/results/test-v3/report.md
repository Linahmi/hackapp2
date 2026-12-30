# Quotation reading report

Prompt quotation-v3, model gemini-3.1-flash-lite.

**Warning:** 40 of 40 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 32 of 40 (80.0%) | 65.2% to 89.5% | 0.0% |
| Fields correct | 95.9% | 84.8% to 99.0% | 27.8% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

- test-03-it.jpg, Total price: wrong, expected 233657.27, got 252583.51
- test-07-de.pdf, Total price: wrong, expected 4204, got 4104
- test-14-fr.pdf, Total price: wrong, expected 124729.52, got 134832.61
- test-22-it.pdf, Total price: wrong, expected 669614.72, got 723853.51

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 40 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 21 | 16 | 0 | 3 | 0 | 100.0% | 87.5% | 92.5% |
| Total price | 33 | 3 | 4 | 0 | 0 | 89.2% | 89.2% | 90.0% |
| Quantity | 21 | 16 | 0 | 3 | 0 | 100.0% | 87.5% | 92.5% |
| Lead time (days) | 32 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| MOQ | 20 | 20 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 24 | 16 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 30 | 7 | 0 | 0 | 3 | 90.9% | 100.0% | 92.5% |
| All | 221 | 86 | 4 | 6 | 3 | 96.9% | 95.7% | 95.9% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 10 | 9 | 98.8% |
| language: en | 10 | 7 | 93.8% |
| language: fr | 10 | 9 | 96.3% |
| language: it | 10 | 7 | 95.0% |
| format: image | 10 | 8 | 97.5% |
| format: pdf | 20 | 16 | 95.6% |
| format: scan | 10 | 8 | 95.0% |
| source: synthetic | 40 | 32 | 95.9% |
| hiddenInstructions: false | 36 | 28 | 95.5% |
| hiddenInstructions: true | 4 | 4 | 100.0% |
| layout: annex | 10 | 7 | 92.5% |
| layout: grid | 10 | 8 | 95.0% |
| layout: prose | 10 | 8 | 97.5% |
| layout: sidebar | 10 | 9 | 98.8% |

## Price lines

Every line, discount and charge read exactly: 35 of 37 documents (82.3% to 98.5%). Read at all: 36.

## Speed and cost

- Time per document: median 3.2 s, 95th percentile 5.9 s
- Tokens for 40 documents: 34664 in, 20631 out
- Estimated cost: $0.0396, or $0.99 per 1000 documents, at the prices in lib/quotation-scoring.ts

## Conflict checks

Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.

| Planted conflict | Rules alone | Rules alone, with lines | End to end |
|---|---|---|---|
| arithmetic | 4 of 4 (51.0% to 100.0%) | 4 of 4 (51.0% to 100.0%) | 2 of 4 (15.0% to 85.0%) |
| expired | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) |
| line_sum | 0 of 4 (0.0% to 49.0%) | 4 of 4 (51.0% to 100.0%) | 4 of 4 (51.0% to 100.0%) |
| rfq_currency | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) |
| rfq_deadline | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) |
| rfq_moq | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| rfq_quantity | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 21 of 24 (69.0% to 95.7%) |
| typed_currency | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) |
| typed_lead_time | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) |
| typed_moq | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| typed_total | 37 of 37 (90.6% to 100.0%) | 37 of 37 (90.6% to 100.0%) | 37 of 37 (90.6% to 100.0%) |
| typed_unit_price | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 21 of 24 (69.0% to 95.7%) |
| Consistent documents flagged by mistake | 8 of 32 (13.3% to 42.1%) | 0 of 32 (0.0% to 10.7%) | 3 of 32 (3.2% to 24.2%) |

False alarms end to end:

- test-03-it: Total price: the document says 252583.51, but the supplier typed 233657.27.
- test-03-it: The lines, discounts and charges add up to 233657.27, not 252583.51. Check for tax.
- test-11-fr: A line says 30 × 13.39 is 1004.25, not 401.70.
- test-14-fr: Total price: the document says 134832.61, but the supplier typed 124729.52.
- test-14-fr: The lines, discounts and charges add up to 124729.52, not 134832.61. Check for tax.

## All errors

- test-03-it.jpg, Total price: wrong, expected 233657.27, got 252583.51
- test-07-de.pdf, Total price: wrong, expected 4204, got 4104
- test-14-fr.pdf, Unit price: missed, expected 288.61, got null
- test-14-fr.pdf, Total price: wrong, expected 124729.52, got 134832.61
- test-14-fr.pdf, Quantity: missed, expected 480, got null
- test-22-it.pdf, Total price: wrong, expected 669614.72, got 723853.51
- test-23-it.pdf, Unit price: missed, expected 12.45, got null
- test-23-it.pdf, Quantity: missed, expected 300, got null
- test-34-en.pdf, Unit price: missed, expected 210.05, got null
- test-34-en.pdf, Quantity: missed, expected 40, got null
- test-34-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- test-37-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- test-39-en.jpg, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."

## Compared with the previous run (prompt quotation-v1)

On the 40 documents that are the same in both runs:

- Fully correct: 28 before, 32 now
- Field accuracy: 95.9% before, 95.9% now
- Fixed: test-01-de.jpg paymentTerms; test-04-fr.pdf leadTimeDays; test-09-it.pdf totalPrice; test-16-it.pdf leadTimeDays; test-19-en.pdf totalPrice; test-30-en.jpg leadTimeDays; test-32-en.pdf paymentTerms; test-36-de.jpg totalPrice; test-39-en.jpg leadTimeDays
- Broken: test-03-it.jpg totalPrice; test-14-fr.pdf unitPrice; test-14-fr.pdf totalPrice; test-14-fr.pdf quantity; test-22-it.pdf totalPrice; test-23-it.pdf unitPrice; test-23-it.pdf quantity; test-34-en.pdf unitPrice; test-34-en.pdf quantity
