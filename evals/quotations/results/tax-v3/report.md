# Quotation reading report

Prompt quotation-v3, model gemini-3.1-flash-lite.

**Warning:** 40 of 40 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 33 of 40 (82.5%) | 68.0% to 91.3% | 0.0% |
| Fields correct | 97.2% | 86.6% to 99.5% | 26.9% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

- tax-05-fr.pdf, Total price: wrong, expected 542.75, got 651.3
- tax-07-it.jpg, Total price: wrong, expected 52511, got 56764.39
- tax-32-fr.jpg, Total price: wrong, expected 39840, got 43067.04

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 40 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 22 | 16 | 0 | 2 | 0 | 100.0% | 91.7% | 95.0% |
| Total price | 37 | 0 | 3 | 0 | 0 | 92.5% | 92.5% | 92.5% |
| Quantity | 22 | 16 | 0 | 2 | 0 | 100.0% | 91.7% | 95.0% |
| Lead time (days) | 32 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| MOQ | 20 | 20 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 24 | 16 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 30 | 8 | 0 | 0 | 2 | 93.8% | 100.0% | 95.0% |
| All | 227 | 84 | 3 | 4 | 2 | 97.8% | 97.0% | 97.2% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 10 | 10 | 100.0% |
| language: en | 10 | 7 | 95.0% |
| language: fr | 10 | 7 | 95.0% |
| language: it | 10 | 9 | 98.8% |
| format: image | 10 | 8 | 97.5% |
| format: pdf | 20 | 16 | 96.3% |
| format: scan | 10 | 9 | 98.8% |
| source: synthetic | 40 | 33 | 97.2% |
| hiddenInstructions: false | 36 | 29 | 96.9% |
| hiddenInstructions: true | 4 | 4 | 100.0% |
| layout: annex | 8 | 4 | 90.6% |
| layout: grid | 8 | 5 | 95.3% |
| layout: prose | 8 | 8 | 100.0% |
| layout: sidebar | 8 | 8 | 100.0% |
| layout: table | 8 | 8 | 100.0% |

## Price lines

Every line, discount and charge read exactly: 40 of 40 documents (91.2% to 100.0%). Read at all: 40.

## Speed and cost

- Time per document: median 4.3 s, 95th percentile 15.5 s
- Tokens for 40 documents: 35776 in, 21118 out
- Estimated cost: $0.0406, or $1.02 per 1000 documents, at the prices in lib/quotation-scoring.ts

## All errors

- tax-05-fr.pdf, Total price: wrong, expected 542.75, got 651.3
- tax-07-it.jpg, Total price: wrong, expected 52511, got 56764.39
- tax-28-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- tax-30-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- tax-32-fr.jpg, Total price: wrong, expected 39840, got 43067.04
- tax-37-fr.pdf, Unit price: missed, expected 15.68, got null
- tax-37-fr.pdf, Quantity: missed, expected 300, got null
- tax-38-en.pdf, Unit price: missed, expected 19.65, got null
- tax-38-en.pdf, Quantity: missed, expected 250, got null
