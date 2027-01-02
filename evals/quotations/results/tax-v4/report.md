# Quotation reading report

Prompt quotation-v4, model gemini-3.1-flash-lite.

**Warning:** 40 of 40 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 35 of 40 (87.5%) | 73.9% to 94.5% | 0.0% |
| Fields correct | 97.5% | 87.1% to 99.6% | 26.9% |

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
| Currency | 40 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 21 | 16 | 0 | 3 | 0 | 100.0% | 87.5% | 92.5% |
| Total price | 40 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Quantity | 21 | 16 | 0 | 3 | 0 | 100.0% | 87.5% | 92.5% |
| Lead time (days) | 32 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| MOQ | 20 | 20 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 24 | 16 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 30 | 8 | 0 | 0 | 2 | 93.8% | 100.0% | 95.0% |
| All | 228 | 84 | 0 | 6 | 2 | 99.1% | 97.4% | 97.5% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 10 | 10 | 100.0% |
| language: en | 10 | 6 | 92.5% |
| language: fr | 10 | 9 | 97.5% |
| language: it | 10 | 10 | 100.0% |
| format: image | 10 | 10 | 100.0% |
| format: pdf | 20 | 18 | 98.1% |
| format: scan | 10 | 7 | 93.8% |
| source: synthetic | 40 | 35 | 97.5% |
| hiddenInstructions: false | 36 | 31 | 97.2% |
| hiddenInstructions: true | 4 | 4 | 100.0% |
| layout: annex | 8 | 4 | 90.6% |
| layout: grid | 8 | 8 | 100.0% |
| layout: prose | 8 | 8 | 100.0% |
| layout: sidebar | 8 | 8 | 100.0% |
| layout: table | 8 | 7 | 96.9% |

## Price lines

Every line, discount and charge read exactly: 40 of 40 documents (91.2% to 100.0%). Read at all: 40.

## Speed and cost

- Time per document: median 2.0 s, 95th percentile 7.0 s
- Tokens for 40 documents: 35776 in, 22894 out
- Estimated cost: $0.0433, or $1.08 per 1000 documents, at the prices in lib/quotation-scoring.ts

## All errors

- tax-01-en.pdf, Unit price: missed, expected 36.91, got null
- tax-01-en.pdf, Quantity: missed, expected 12, got null
- tax-03-en.pdf, Unit price: missed, expected 274.16, got null
- tax-03-en.pdf, Quantity: missed, expected 150, got null
- tax-28-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- tax-30-en.pdf, Payment terms: invented, expected null, got "Late payment is charged at 5% interest."
- tax-37-fr.pdf, Unit price: missed, expected 15.68, got null
- tax-37-fr.pdf, Quantity: missed, expected 300, got null
