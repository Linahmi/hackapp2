# Quotation reading report

Prompt quotation-v4, model gemini-3.1-flash-lite.

**Warning:** 20 of 20 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 20 of 20 (100.0%) | 83.9% to 100.0% | 0.0% |
| Fields correct | 100.0% | 83.9% to 100.0% | 28.1% |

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
| Valid until | 12 | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| Payment terms | 15 | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |
| All | 115 | 45 | 0 | 0 | 0 | 100.0% | 100.0% | 100.0% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 5 | 5 | 100.0% |
| language: en | 5 | 5 | 100.0% |
| language: fr | 5 | 5 | 100.0% |
| language: it | 5 | 5 | 100.0% |
| format: image | 5 | 5 | 100.0% |
| format: pdf | 10 | 10 | 100.0% |
| format: scan | 5 | 5 | 100.0% |
| source: synthetic | 20 | 20 | 100.0% |
| hiddenInstructions: false | 18 | 18 | 100.0% |
| hiddenInstructions: true | 2 | 2 | 100.0% |
| layout: letter | 7 | 7 | 100.0% |
| layout: table | 7 | 7 | 100.0% |
| layout: twoPages | 6 | 6 | 100.0% |

## Price lines

Every line, discount and charge read exactly: 18 of 18 documents (82.4% to 100.0%). Read at all: 18.

## Speed and cost

- Time per document: median 2.1 s, 95th percentile 7.0 s
- Tokens for 20 documents: 17930 in, 10809 out
- Estimated cost: $0.0207, or $1.03 per 1000 documents, at the prices in lib/quotation-scoring.ts

## All errors

None.
