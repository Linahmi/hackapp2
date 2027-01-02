# Quotation reading report

Prompt quotation-v4, model gemini-3.1-flash-lite.

**Warning:** 40 of 40 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 33 of 40 (82.5%) | 68.0% to 91.3% | 0.0% |
| Fields correct | 96.3% | 85.3% to 99.1% | 27.8% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

- test-10-fr.jpg, Total price: wrong, expected 2785.07, got 2531.88

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 40 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 20 | 16 | 0 | 4 | 0 | 100.0% | 83.3% | 90.0% |
| Total price | 36 | 3 | 1 | 0 | 0 | 97.3% | 97.3% | 97.5% |
| Quantity | 20 | 16 | 0 | 4 | 0 | 100.0% | 83.3% | 90.0% |
| Lead time (days) | 32 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| MOQ | 20 | 20 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 24 | 16 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 30 | 7 | 0 | 0 | 3 | 90.9% | 100.0% | 92.5% |
| All | 222 | 86 | 1 | 8 | 3 | 98.2% | 96.1% | 96.3% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 10 | 10 | 100.0% |
| language: en | 10 | 6 | 91.3% |
| language: fr | 10 | 9 | 98.8% |
| language: it | 10 | 8 | 95.0% |
| format: image | 10 | 7 | 95.0% |
| format: pdf | 20 | 17 | 96.3% |
| format: scan | 10 | 9 | 97.5% |
| source: synthetic | 40 | 33 | 96.3% |
| hiddenInstructions: false | 36 | 30 | 96.2% |
| hiddenInstructions: true | 4 | 3 | 96.9% |
| layout: annex | 10 | 5 | 88.8% |
| layout: grid | 10 | 10 | 100.0% |
| layout: prose | 10 | 10 | 100.0% |
| layout: sidebar | 10 | 8 | 96.3% |

## Price lines

Every line, discount and charge read exactly: 36 of 37 documents (86.2% to 99.5%). Read at all: 36.

## Speed and cost

- Time per document: median 2.2 s, 95th percentile 4.7 s
- Tokens for 40 documents: 34664 in, 21706 out
- Estimated cost: $0.0412, or $1.03 per 1000 documents, at the prices in lib/quotation-scoring.ts

## All errors

- test-10-fr.jpg, Total price: wrong, expected 2785.07, got 2531.88
- test-12-it.jpg, Unit price: missed, expected 114.09, got null
- test-12-it.jpg, Quantity: missed, expected 75, got null
- test-23-it.pdf, Unit price: missed, expected 12.45, got null
- test-23-it.pdf, Quantity: missed, expected 300, got null
- test-25-en.pdf, Unit price: missed, expected 222.46, got null
- test-25-en.pdf, Quantity: missed, expected 480, got null
- test-34-en.pdf, Unit price: missed, expected 210.05, got null
- test-34-en.pdf, Quantity: missed, expected 40, got null
- test-34-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- test-37-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- test-39-en.jpg, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
