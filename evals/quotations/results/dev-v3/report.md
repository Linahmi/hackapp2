# Quotation reading report

Prompt quotation-v3, model gemini-2.5-flash-lite, gemini-3.1-flash-lite.

**Warning:** More than one model answered, because the first one failed on some documents.

**Warning:** 20 of 20 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 18 of 20 (90.0%) | 69.9% to 97.2% | 0.0% |
| Fields correct | 98.8% | 81.9% to 99.9% | 28.1% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

- dev-04-de.jpg, Total price: wrong, expected 8234.46, got 9799.01

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 20 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Total price | 17 | 2 | 1 | 0 | 0 | 94.4% | 94.4% | 95.0% |
| Quantity | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Lead time (days) | 16 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| MOQ | 10 | 10 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 11 | 8 | 0 | 1 | 0 | 100.0% | 91.7% | 95.0% |
| Payment terms | 15 | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| All | 113 | 45 | 1 | 1 | 0 | 99.1% | 98.3% | 98.8% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 5 | 4 | 97.5% |
| language: en | 5 | 5 | 100.0% |
| language: fr | 5 | 4 | 97.5% |
| language: it | 5 | 5 | 100.0% |
| format: image | 5 | 3 | 95.0% |
| format: pdf | 10 | 10 | 100.0% |
| format: scan | 5 | 5 | 100.0% |
| source: synthetic | 20 | 18 | 98.8% |
| hiddenInstructions: false | 18 | 16 | 98.6% |
| hiddenInstructions: true | 2 | 2 | 100.0% |
| layout: letter | 7 | 5 | 96.4% |
| layout: table | 7 | 7 | 100.0% |
| layout: twoPages | 6 | 6 | 100.0% |

## Price lines

Every line, discount and charge read exactly: 18 of 18 documents (82.4% to 100.0%). Read at all: 18.

## Speed and cost

- Time per document: median 1.9 s, 95th percentile 35.5 s
- Tokens for 20 documents: 15988 in, 10404 out
- Estimated cost: $0.0180, or $0.90 per 1000 documents, at the prices in lib/quotation-scoring.ts

## Conflict checks

Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.

| Planted conflict | Rules alone | Rules alone, with lines | End to end |
|---|---|---|---|
| arithmetic | 2 of 2 (34.2% to 100.0%) | 2 of 2 (34.2% to 100.0%) | 2 of 2 (34.2% to 100.0%) |
| expired | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 11 of 12 (64.6% to 98.5%) |
| line_sum | 0 of 2 (0.0% to 65.8%) | 2 of 2 (34.2% to 100.0%) | 2 of 2 (34.2% to 100.0%) |
| rfq_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| rfq_deadline | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) |
| rfq_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) |
| rfq_quantity | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| typed_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) |
| typed_lead_time | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) |
| typed_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) |
| typed_total | 18 of 18 (82.4% to 100.0%) | 18 of 18 (82.4% to 100.0%) | 18 of 18 (82.4% to 100.0%) |
| typed_unit_price | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) |
| Consistent documents flagged by mistake | 5 of 16 (14.2% to 55.6%) | 0 of 16 (0.0% to 19.4%) | 1 of 16 (1.1% to 28.3%) |

False alarms end to end:

- dev-04-de: Total price: the document says 9799.01, but the supplier typed 8234.46.
- dev-04-de: The lines, discounts and charges add up to 8234.46, not 9799.01. Check for tax.

## All errors

- dev-04-de.jpg, Total price: wrong, expected 8234.46, got 9799.01
- dev-20-fr.jpg, Valid until: missed, expected "2027-04-20", got null

## Compared with the previous run (prompt quotation-v1)

On the 20 documents that are the same in both runs:

- Fully correct: 12 before, 18 now
- Field accuracy: 93.1% before, 98.8% now
- Fixed: dev-02-fr.pdf totalPrice; dev-02-fr.pdf leadTimeDays; dev-03-fr.pdf totalPrice; dev-03-fr.pdf leadTimeDays; dev-05-en.jpg totalPrice; dev-09-it.pdf totalPrice; dev-12-it.pdf totalPrice; dev-14-de.pdf leadTimeDays; dev-18-fr.jpg totalPrice; dev-19-it.pdf currency; dev-19-it.pdf quantity
- Broken: dev-04-de.jpg totalPrice; dev-20-fr.jpg validUntil
