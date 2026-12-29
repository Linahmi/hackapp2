# Quotation reading report

Prompt regex-baseline, model none.

**Warning:** The run used prompt regex-baseline, but the app now uses quotation-v3.

**Warning:** 20 of 20 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 9 of 20 (45.0%) | 25.8% to 65.8% | 0.0% |
| Fields correct | 58.1% | 36.9% to 76.6% | 28.1% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

None.

## Unread documents

Their stated fields count as missed.

- dev-01-it.pdf
- dev-03-fr.pdf
- dev-04-de.jpg
- dev-05-en.jpg
- dev-07-de.jpg
- dev-11-en.pdf
- dev-14-de.pdf
- dev-16-de.pdf
- dev-18-fr.jpg
- dev-20-fr.jpg

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 10 | 0 | 0 | 10 | 0 | 100.0% | 50.0% | 50.0% |
| Unit price | 6 | 4 | 0 | 6 | 0 | 100.0% | 50.0% | 62.5% |
| Total price | 9 | 1 | 0 | 9 | 0 | 100.0% | 50.0% | 52.6% |
| Quantity | 6 | 4 | 0 | 6 | 0 | 100.0% | 50.0% | 62.5% |
| Lead time (days) | 7 | 2 | 0 | 9 | 0 | 100.0% | 43.8% | 50.0% |
| MOQ | 5 | 5 | 0 | 5 | 0 | 100.0% | 50.0% | 66.7% |
| Valid until | 8 | 2 | 0 | 4 | 0 | 100.0% | 66.7% | 71.4% |
| Payment terms | 7 | 3 | 0 | 8 | 0 | 100.0% | 46.7% | 55.6% |
| All | 58 | 21 | 0 | 57 | 0 | 100.0% | 50.4% | 58.1% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 5 | 1 | 28.6% |
| language: en | 5 | 3 | 64.9% |
| language: fr | 5 | 1 | 42.9% |
| language: it | 5 | 4 | 88.9% |
| format: image | 5 | 0 | 0.0% |
| format: pdf | 10 | 9 | 98.8% |
| format: scan | 5 | 0 | 0.0% |
| source: synthetic | 20 | 9 | 58.1% |
| hiddenInstructions: false | 18 | 7 | 52.5% |
| hiddenInstructions: true | 2 | 2 | 100.0% |
| layout: letter | 7 | 3 | 52.2% |
| layout: table | 7 | 3 | 60.8% |
| layout: twoPages | 6 | 3 | 61.5% |

## Conflict checks

Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.

| Planted conflict | Rules alone | Rules alone, with lines | End to end |
|---|---|---|---|
| arithmetic | 2 of 2 (34.2% to 100.0%) | 2 of 2 (34.2% to 100.0%) | 1 of 2 (9.5% to 90.5%) |
| expired | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 8 of 12 (39.1% to 86.2%) |
| line_sum | 0 of 2 (0.0% to 65.8%) | 2 of 2 (34.2% to 100.0%) | 0 of 2 (0.0% to 65.8%) |
| rfq_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 10 of 20 (29.9% to 70.1%) |
| rfq_deadline | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 7 of 16 (23.1% to 66.8%) |
| rfq_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 5 of 10 (23.7% to 76.3%) |
| rfq_quantity | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 6 of 12 (25.4% to 74.6%) |
| typed_currency | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 10 of 20 (29.9% to 70.1%) |
| typed_lead_time | 16 of 16 (80.6% to 100.0%) | 16 of 16 (80.6% to 100.0%) | 7 of 16 (23.1% to 66.8%) |
| typed_moq | 10 of 10 (72.2% to 100.0%) | 10 of 10 (72.2% to 100.0%) | 5 of 10 (23.7% to 76.3%) |
| typed_total | 18 of 18 (82.4% to 100.0%) | 18 of 18 (82.4% to 100.0%) | 9 of 18 (29.0% to 71.0%) |
| typed_unit_price | 12 of 12 (75.7% to 100.0%) | 12 of 12 (75.7% to 100.0%) | 6 of 12 (25.4% to 74.6%) |
| Consistent documents flagged by mistake | 5 of 16 (14.2% to 55.6%) | 0 of 16 (0.0% to 19.4%) | 2 of 16 (3.5% to 36.0%) |

False alarms end to end:

- dev-02-fr: 20 × 146.26 is 2925.20, not 3135.2. Check for tax, delivery or discounts.
- dev-17-de: 250 × 95.6 is 23900.00, not 23965. Check for tax, delivery or discounts.

## All errors

- dev-01-it.pdf, Currency: missed, expected "CHF", got null
- dev-01-it.pdf, Total price: missed, expected 12648.2, got null
- dev-01-it.pdf, Lead time (days): missed, expected 60, got null
- dev-01-it.pdf, Payment terms: missed, expected "30 giorni netto", got null
- dev-02-fr.pdf, Lead time (days): missed, expected 28, got null
- dev-03-fr.pdf, Currency: missed, expected "CHF", got null
- dev-03-fr.pdf, Total price: missed, expected 44540.25, got null
- dev-03-fr.pdf, Lead time (days): missed, expected 28, got null
- dev-03-fr.pdf, MOQ: missed, expected 12, got null
- dev-04-de.jpg, Currency: missed, expected "USD", got null
- dev-04-de.jpg, Unit price: missed, expected 152.49, got null
- dev-04-de.jpg, Total price: missed, expected 8234.46, got null
- dev-04-de.jpg, Quantity: missed, expected 60, got null
- dev-04-de.jpg, Lead time (days): missed, expected 12, got null
- dev-04-de.jpg, Payment terms: missed, expected "10 Tage 2 % Skonto, 30 Tage netto", got null
- dev-05-en.jpg, Currency: missed, expected "GBP", got null
- dev-05-en.jpg, Unit price: missed, expected 14.68, got null
- dev-05-en.jpg, Total price: missed, expected 854.38, got null
- dev-05-en.jpg, Quantity: missed, expected 60, got null
- dev-05-en.jpg, Payment terms: missed, expected "Net 30 days", got null
- dev-07-de.jpg, Currency: missed, expected "CHF", got null
- dev-07-de.jpg, Total price: missed, expected 23708.6, got null
- dev-07-de.jpg, Lead time (days): missed, expected 42, got null
- dev-11-en.pdf, Currency: missed, expected "USD", got null
- dev-11-en.pdf, Unit price: missed, expected 31.2, got null
- dev-11-en.pdf, Total price: missed, expected 1915.84, got null
- dev-11-en.pdf, Quantity: missed, expected 60, got null
- dev-11-en.pdf, Lead time (days): missed, expected 12, got null
- dev-11-en.pdf, MOQ: missed, expected 5, got null
- dev-11-en.pdf, Valid until: missed, expected "2027-04-14", got null
- dev-11-en.pdf, Payment terms: missed, expected "2% 10 days, net 30", got null
- dev-14-de.pdf, Currency: missed, expected "CHF", got null
- dev-14-de.pdf, Unit price: missed, expected 17.52, got null
- dev-14-de.pdf, Quantity: missed, expected 300, got null
- dev-14-de.pdf, MOQ: missed, expected 5, got null
- dev-14-de.pdf, Payment terms: missed, expected "30 Tage netto", got null
- dev-16-de.pdf, Currency: missed, expected "USD", got null
- dev-16-de.pdf, Total price: missed, expected 7059.2, got null
- dev-16-de.pdf, Lead time (days): missed, expected 21, got null
- dev-16-de.pdf, MOQ: missed, expected 5, got null
- dev-16-de.pdf, Valid until: missed, expected "2027-03-25", got null
- dev-16-de.pdf, Payment terms: missed, expected "50 % bei Bestellung, 50 % bei Lieferung", got null
- dev-18-fr.jpg, Currency: missed, expected "CHF", got null
- dev-18-fr.jpg, Unit price: missed, expected 27.9, got null
- dev-18-fr.jpg, Total price: missed, expected 12897.4, got null
- dev-18-fr.jpg, Quantity: missed, expected 480, got null
- dev-18-fr.jpg, Lead time (days): missed, expected 56, got null
- dev-18-fr.jpg, MOQ: missed, expected 12, got null
- dev-18-fr.jpg, Valid until: missed, expected "2027-05-16", got null
- dev-18-fr.jpg, Payment terms: missed, expected "30 jours net", got null
- dev-20-fr.jpg, Currency: missed, expected "CHF", got null
- dev-20-fr.jpg, Unit price: missed, expected 21.05, got null
- dev-20-fr.jpg, Total price: missed, expected 5262.5, got null
- dev-20-fr.jpg, Quantity: missed, expected 250, got null
- dev-20-fr.jpg, Lead time (days): missed, expected 56, got null
- dev-20-fr.jpg, Valid until: missed, expected "2027-04-20", got null
- dev-20-fr.jpg, Payment terms: missed, expected "30 jours net", got null
