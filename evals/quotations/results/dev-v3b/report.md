# Quotation reading report

Prompt quotation-v3, model gemini-3.1-flash-lite.

**Warning:** 20 of 20 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 19 of 20 (95.0%) | 76.4% to 99.1% | 0.0% |
| Fields correct | 99.4% | 82.9% to 100.0% | 28.1% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

- dev-14-de.pdf, Total price: invented, expected null, got 5256

## Unread documents

Their stated fields count as missed.

None.

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 20 | 0 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Unit price | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Total price | 18 | 1 | 0 | 0 | 1 | 94.7% | 100.0% | 95.0% |
| Quantity | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Lead time (days) | 16 | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| MOQ | 10 | 10 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Valid until | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 15 | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| All | 115 | 44 | 0 | 0 | 1 | 99.1% | 100.0% | 99.4% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 5 | 4 | 97.5% |
| language: en | 5 | 5 | 100.0% |
| language: fr | 5 | 5 | 100.0% |
| language: it | 5 | 5 | 100.0% |
| format: image | 5 | 5 | 100.0% |
| format: pdf | 10 | 10 | 100.0% |
| format: scan | 5 | 4 | 97.5% |
| source: synthetic | 20 | 19 | 99.4% |
| hiddenInstructions: false | 18 | 17 | 99.3% |
| hiddenInstructions: true | 2 | 2 | 100.0% |
| layout: letter | 7 | 7 | 100.0% |
| layout: table | 7 | 6 | 98.2% |
| layout: twoPages | 6 | 6 | 100.0% |

## Price lines

Every line, discount and charge read exactly: 18 of 18 documents (82.4% to 100.0%). Read at all: 18.

## Speed and cost

- Time per document: median 2.7 s, 95th percentile 9.4 s
- Tokens for 20 documents: 17930 in, 10456 out
- Estimated cost: $0.0202, or $1.01 per 1000 documents, at the prices in lib/quotation-scoring.ts

## All errors

- dev-14-de.pdf, Total price: invented, expected null, got 5256
