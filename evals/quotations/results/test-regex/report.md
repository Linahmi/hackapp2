# Quotation reading report

Prompt regex-baseline, model none.

**Warning:** The run used prompt regex-baseline, but the app now uses quotation-v3.

**Warning:** 40 of 40 documents are synthetic. They say nothing about accuracy on real documents.

| | Result | 95% interval | Always-blank baseline |
|---|---|---|---|
| Documents fully correct | 0 of 40 (0.0%) | 0.0% to 8.8% | 0.0% |
| Fields correct | 33.2% | 20.7% to 48.7% | 27.8% |

Fields in one document are not independent, so the field interval counts documents, not fields. Documents from one supplier are not independent either; with several of those, the true uncertainty is larger.

## Costly errors

A wrong or invented total, currency or quantity.

None.

## Unread documents

Their stated fields count as missed.

- test-01-de.jpg
- test-02-fr.pdf
- test-03-it.jpg
- test-04-fr.pdf
- test-05-de.pdf
- test-08-it.pdf
- test-10-fr.jpg
- test-11-fr.pdf
- test-12-it.jpg
- test-14-fr.pdf
- test-21-it.pdf
- test-22-it.pdf
- test-24-fr.jpg
- test-25-en.pdf
- test-26-fr.jpg
- test-28-de.pdf
- test-30-en.jpg
- test-33-en.jpg
- test-36-de.jpg
- test-39-en.jpg

## Fields

| Field | Correct | Correctly absent | Wrong | Missed | Invented | Precision | Recall | Accuracy |
|---|---|---|---|---|---|---|---|---|
| Currency | 20 | 0 | 0 | 20 | 0 | 100.0% | 50.0% | 50.0% |
| Unit price | 11 | 8 | 0 | 13 | 0 | 100.0% | 45.8% | 59.4% |
| Total price | 0 | 1 | 0 | 37 | 0 | n/a | 0.0% | 2.6% |
| Quantity | 11 | 8 | 0 | 13 | 0 | 100.0% | 45.8% | 59.4% |
| Lead time (days) | 4 | 5 | 0 | 28 | 0 | 100.0% | 12.5% | 24.3% |
| MOQ | 0 | 11 | 0 | 20 | 0 | n/a | 0.0% | 35.5% |
| Valid until | 0 | 9 | 0 | 24 | 0 | n/a | 0.0% | 27.3% |
| Payment terms | 0 | 4 | 0 | 30 | 0 | n/a | 0.0% | 11.8% |
| All | 46 | 46 | 0 | 185 | 0 | 100.0% | 19.9% | 33.2% |

## Breakdown

| Group | Documents | Fully correct | Field accuracy |
|---|---|---|---|
| language: de | 10 | 0 | 41.1% |
| language: en | 10 | 0 | 36.6% |
| language: fr | 10 | 0 | 19.4% |
| language: it | 10 | 0 | 34.8% |
| format: image | 10 | 0 | 0.0% |
| format: pdf | 20 | 0 | 57.5% |
| format: scan | 10 | 0 | 0.0% |
| source: synthetic | 40 | 0 | 33.2% |
| hiddenInstructions: false | 36 | 0 | 34.7% |
| hiddenInstructions: true | 4 | 0 | 19.2% |
| layout: annex | 10 | 0 | 27.7% |
| layout: grid | 10 | 0 | 40.8% |
| layout: prose | 10 | 0 | 22.2% |
| layout: sidebar | 10 | 0 | 39.7% |

## Conflict checks

Rules alone use the label values, without and with the labelled price lines; end to end uses what this run read. Several cases share one document, so the intervals are too narrow.

| Planted conflict | Rules alone | Rules alone, with lines | End to end |
|---|---|---|---|
| arithmetic | 4 of 4 (51.0% to 100.0%) | 4 of 4 (51.0% to 100.0%) | 0 of 4 (0.0% to 49.0%) |
| expired | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 0 of 24 (0.0% to 13.8%) |
| line_sum | 0 of 4 (0.0% to 49.0%) | 4 of 4 (51.0% to 100.0%) | 0 of 4 (0.0% to 49.0%) |
| rfq_currency | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) | 20 of 40 (35.2% to 64.8%) |
| rfq_deadline | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) | 4 of 32 (5.0% to 28.1%) |
| rfq_moq | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 0 of 20 (0.0% to 16.1%) |
| rfq_quantity | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 11 of 24 (27.9% to 64.9%) |
| typed_currency | 40 of 40 (91.2% to 100.0%) | 40 of 40 (91.2% to 100.0%) | 20 of 40 (35.2% to 64.8%) |
| typed_lead_time | 32 of 32 (89.3% to 100.0%) | 32 of 32 (89.3% to 100.0%) | 4 of 32 (5.0% to 28.1%) |
| typed_moq | 20 of 20 (83.9% to 100.0%) | 20 of 20 (83.9% to 100.0%) | 0 of 20 (0.0% to 16.1%) |
| typed_total | 37 of 37 (90.6% to 100.0%) | 37 of 37 (90.6% to 100.0%) | 0 of 37 (0.0% to 9.4%) |
| typed_unit_price | 24 of 24 (86.2% to 100.0%) | 24 of 24 (86.2% to 100.0%) | 11 of 24 (27.9% to 64.9%) |
| Consistent documents flagged by mistake | 8 of 32 (13.3% to 42.1%) | 0 of 32 (0.0% to 10.7%) | 0 of 32 (0.0% to 10.7%) |

False alarms end to end:

None.

## All errors

- test-01-de.jpg, Currency: missed, expected "EUR", got null
- test-01-de.jpg, Total price: missed, expected 96030.46, got null
- test-01-de.jpg, Lead time (days): missed, expected 45, got null
- test-01-de.jpg, MOQ: missed, expected 10, got null
- test-01-de.jpg, Valid until: missed, expected "2027-04-09", got null
- test-02-fr.pdf, Currency: missed, expected "CHF", got null
- test-02-fr.pdf, Unit price: missed, expected 35.7, got null
- test-02-fr.pdf, Total price: missed, expected 2142, got null
- test-02-fr.pdf, Quantity: missed, expected 60, got null
- test-02-fr.pdf, Lead time (days): missed, expected 60, got null
- test-02-fr.pdf, Valid until: missed, expected "2027-04-25", got null
- test-03-it.jpg, Currency: missed, expected "CHF", got null
- test-03-it.jpg, Total price: missed, expected 233657.27, got null
- test-03-it.jpg, Lead time (days): missed, expected 14, got null
- test-03-it.jpg, MOQ: missed, expected 5, got null
- test-03-it.jpg, Valid until: missed, expected "2027-04-06", got null
- test-04-fr.pdf, Currency: missed, expected "CHF", got null
- test-04-fr.pdf, Total price: missed, expected 8929.5, got null
- test-04-fr.pdf, Lead time (days): missed, expected 28, got null
- test-04-fr.pdf, Payment terms: missed, expected "un tiers d'acompte, solde 30 jours après livraison", got null
- test-05-de.pdf, Currency: missed, expected "EUR", got null
- test-05-de.pdf, Unit price: missed, expected 28.65, got null
- test-05-de.pdf, Total price: missed, expected 544.35, got null
- test-05-de.pdf, Quantity: missed, expected 20, got null
- test-05-de.pdf, Lead time (days): missed, expected 21, got null
- test-05-de.pdf, MOQ: missed, expected 5, got null
- test-05-de.pdf, Valid until: missed, expected "2027-04-28", got null
- test-05-de.pdf, Payment terms: missed, expected "Vorauskasse", got null
- test-06-de.pdf, Total price: missed, expected 12755.06, got null
- test-06-de.pdf, MOQ: missed, expected 5, got null
- test-06-de.pdf, Valid until: missed, expected "2027-06-02", got null
- test-07-de.pdf, Total price: missed, expected 4204, got null
- test-07-de.pdf, MOQ: missed, expected 12, got null
- test-07-de.pdf, Payment terms: missed, expected "14 Tage netto", got null
- test-08-it.pdf, Currency: missed, expected "CHF", got null
- test-08-it.pdf, Total price: missed, expected 57945.75, got null
- test-08-it.pdf, Lead time (days): missed, expected 21, got null
- test-08-it.pdf, MOQ: missed, expected 10, got null
- test-08-it.pdf, Valid until: missed, expected "2027-03-09", got null
- test-08-it.pdf, Payment terms: missed, expected "pagamento anticipato", got null
- test-09-it.pdf, Total price: missed, expected 85211.1, got null
- test-09-it.pdf, Lead time (days): missed, expected 90, got null
- test-09-it.pdf, Valid until: missed, expected "2027-04-01", got null
- test-09-it.pdf, Payment terms: missed, expected "45 giorni data fattura", got null
- test-10-fr.jpg, Currency: missed, expected "CHF", got null
- test-10-fr.jpg, Unit price: missed, expected 210.99, got null
- test-10-fr.jpg, Total price: missed, expected 2785.07, got null
- test-10-fr.jpg, Quantity: missed, expected 12, got null
- test-10-fr.jpg, Lead time (days): missed, expected 45, got null
- test-10-fr.jpg, Valid until: missed, expected "2027-05-15", got null
- test-11-fr.pdf, Currency: missed, expected "CHF", got null
- test-11-fr.pdf, Total price: missed, expected 16668.75, got null
- test-11-fr.pdf, Lead time (days): missed, expected 56, got null
- test-11-fr.pdf, Valid until: missed, expected "2027-03-22", got null
- test-11-fr.pdf, Payment terms: missed, expected "paiement d'avance", got null
- test-12-it.jpg, Currency: missed, expected "CHF", got null
- test-12-it.jpg, Unit price: missed, expected 114.09, got null
- test-12-it.jpg, Total price: missed, expected 8520.05, got null
- test-12-it.jpg, Quantity: missed, expected 75, got null
- test-12-it.jpg, Payment terms: missed, expected "pagamento anticipato", got null
- test-13-it.pdf, Total price: missed, expected 11270.4, got null
- test-13-it.pdf, Lead time (days): missed, expected 21, got null
- test-13-it.pdf, Payment terms: missed, expected "pagamento anticipato", got null
- test-14-fr.pdf, Currency: missed, expected "CHF", got null
- test-14-fr.pdf, Unit price: missed, expected 288.61, got null
- test-14-fr.pdf, Total price: missed, expected 124729.52, got null
- test-14-fr.pdf, Quantity: missed, expected 480, got null
- test-14-fr.pdf, Lead time (days): missed, expected 45, got null
- test-14-fr.pdf, MOQ: missed, expected 5, got null
- test-14-fr.pdf, Valid until: missed, expected "2027-03-28", got null
- test-14-fr.pdf, Payment terms: missed, expected "un tiers d'acompte, solde 30 jours après livraison", got null
- test-15-de.pdf, Total price: missed, expected 54034.42, got null
- test-15-de.pdf, Lead time (days): missed, expected 42, got null
- test-15-de.pdf, Valid until: missed, expected "2027-05-01", got null
- test-15-de.pdf, Payment terms: missed, expected "1/3 Anzahlung, Rest 30 Tage nach Lieferung", got null
- test-16-it.pdf, Total price: missed, expected 20464.6, got null
- test-16-it.pdf, Lead time (days): missed, expected 14, got null
- test-16-it.pdf, MOQ: missed, expected 10, got null
- test-16-it.pdf, Payment terms: missed, expected "un terzo di acconto, saldo 30 giorni dopo la consegna", got null
- test-17-fr.pdf, Total price: missed, expected 7660.55, got null
- test-17-fr.pdf, MOQ: missed, expected 5, got null
- test-17-fr.pdf, Valid until: missed, expected "2027-03-17", got null
- test-17-fr.pdf, Payment terms: missed, expected "un tiers d'acompte, solde 30 jours après livraison", got null
- test-18-en.pdf, Total price: missed, expected 24110, got null
- test-18-en.pdf, MOQ: missed, expected 5, got null
- test-18-en.pdf, Payment terms: missed, expected "One third deposit, balance 30 days after delivery", got null
- test-19-en.pdf, Total price: missed, expected 133962, got null
- test-19-en.pdf, Lead time (days): missed, expected 21, got null
- test-19-en.pdf, MOQ: missed, expected 5, got null
- test-19-en.pdf, Payment terms: missed, expected "One third deposit, balance 30 days after delivery", got null
- test-20-it.pdf, Total price: missed, expected 252481.6, got null
- test-20-it.pdf, Valid until: missed, expected "2027-02-19", got null
- test-20-it.pdf, Payment terms: missed, expected "45 giorni data fattura", got null
- test-21-it.pdf, Currency: missed, expected "EUR", got null
- test-21-it.pdf, Total price: missed, expected 7252.22, got null
- test-21-it.pdf, MOQ: missed, expected 12, got null
- test-21-it.pdf, Valid until: missed, expected "2027-04-09", got null
- test-21-it.pdf, Payment terms: missed, expected "45 giorni data fattura", got null
- test-22-it.pdf, Currency: missed, expected "CHF", got null
- test-22-it.pdf, Total price: missed, expected 669614.72, got null
- test-22-it.pdf, Lead time (days): missed, expected 21, got null
- test-22-it.pdf, MOQ: missed, expected 10, got null
- test-22-it.pdf, Payment terms: missed, expected "45 giorni data fattura", got null
- test-23-it.pdf, Total price: missed, expected 3845, got null
- test-23-it.pdf, Lead time (days): missed, expected 90, got null
- test-23-it.pdf, Payment terms: missed, expected "pagamento anticipato", got null
- test-24-fr.jpg, Currency: missed, expected "USD", got null
- test-24-fr.jpg, Unit price: missed, expected 6.37, got null
- test-24-fr.jpg, Total price: missed, expected 1592.5, got null
- test-24-fr.jpg, Quantity: missed, expected 250, got null
- test-24-fr.jpg, Lead time (days): missed, expected 12, got null
- test-24-fr.jpg, Valid until: missed, expected "2027-03-28", got null
- test-24-fr.jpg, Payment terms: missed, expected "paiement d'avance", got null
- test-25-en.pdf, Currency: missed, expected "USD", got null
- test-25-en.pdf, Unit price: missed, expected 222.46, got null
- test-25-en.pdf, Total price: missed, expected 107045.8, got null
- test-25-en.pdf, Quantity: missed, expected 480, got null
- test-25-en.pdf, Payment terms: missed, expected "One third deposit, balance 30 days after delivery", got null
- test-26-fr.jpg, Currency: missed, expected "EUR", got null
- test-26-fr.jpg, Unit price: missed, expected 13.56, got null
- test-26-fr.jpg, Total price: missed, expected 2214, got null
- test-26-fr.jpg, Quantity: missed, expected 150, got null
- test-26-fr.jpg, Lead time (days): missed, expected 10, got null
- test-26-fr.jpg, MOQ: missed, expected 5, got null
- test-26-fr.jpg, Payment terms: missed, expected "paiement d'avance", got null
- test-27-de.pdf, Total price: missed, expected 459, got null
- test-27-de.pdf, Payment terms: missed, expected "1/3 Anzahlung, Rest 30 Tage nach Lieferung", got null
- test-28-de.pdf, Currency: missed, expected "CHF", got null
- test-28-de.pdf, Unit price: missed, expected 10.49, got null
- test-28-de.pdf, Quantity: missed, expected 20, got null
- test-28-de.pdf, Lead time (days): missed, expected 10, got null
- test-28-de.pdf, MOQ: missed, expected 10, got null
- test-29-en.pdf, Unit price: missed, expected 13.15, got null
- test-29-en.pdf, Total price: missed, expected 6312, got null
- test-29-en.pdf, Quantity: missed, expected 480, got null
- test-29-en.pdf, Lead time (days): missed, expected 56, got null
- test-29-en.pdf, Valid until: missed, expected "2027-03-18", got null
- test-29-en.pdf, Payment terms: missed, expected "Cash in advance", got null
- test-30-en.jpg, Currency: missed, expected "EUR", got null
- test-30-en.jpg, Unit price: missed, expected 96.7, got null
- test-30-en.jpg, Total price: missed, expected 2417.5, got null
- test-30-en.jpg, Quantity: missed, expected 25, got null
- test-30-en.jpg, Lead time (days): missed, expected 14, got null
- test-30-en.jpg, Valid until: missed, expected "2027-04-28", got null
- test-30-en.jpg, Payment terms: missed, expected "45 days after invoice date", got null
- test-31-de.pdf, Total price: missed, expected 138.6, got null
- test-31-de.pdf, MOQ: missed, expected 10, got null
- test-31-de.pdf, Valid until: missed, expected "2027-05-02", got null
- test-31-de.pdf, Payment terms: missed, expected "Vorauskasse", got null
- test-32-en.pdf, Total price: missed, expected 11399.45, got null
- test-32-en.pdf, Lead time (days): missed, expected 10, got null
- test-32-en.pdf, Valid until: missed, expected "2027-04-13", got null
- test-33-en.jpg, Currency: missed, expected "EUR", got null
- test-33-en.jpg, Total price: missed, expected 26930, got null
- test-33-en.jpg, Lead time (days): missed, expected 56, got null
- test-33-en.jpg, Valid until: missed, expected "2027-04-14", got null
- test-33-en.jpg, Payment terms: missed, expected "Cash in advance", got null
- test-34-en.pdf, Total price: missed, expected 7561.8, got null
- test-34-en.pdf, Lead time (days): missed, expected 56, got null
- test-34-en.pdf, Valid until: missed, expected "2027-06-01", got null
- test-35-de.pdf, MOQ: missed, expected 12, got null
- test-35-de.pdf, Payment terms: missed, expected "1/3 Anzahlung, Rest 30 Tage nach Lieferung", got null
- test-36-de.jpg, Currency: missed, expected "EUR", got null
- test-36-de.jpg, Unit price: missed, expected 173.64, got null
- test-36-de.jpg, Total price: missed, expected 3369.16, got null
- test-36-de.jpg, Quantity: missed, expected 20, got null
- test-36-de.jpg, Lead time (days): missed, expected 56, got null
- test-36-de.jpg, MOQ: missed, expected 5, got null
- test-36-de.jpg, Payment terms: missed, expected "14 Tage netto", got null
- test-37-en.pdf, Total price: missed, expected 129974.4, got null
- test-37-en.pdf, Lead time (days): missed, expected 21, got null
- test-37-en.pdf, MOQ: missed, expected 12, got null
- test-38-fr.pdf, Total price: missed, expected 27178.11, got null
- test-38-fr.pdf, Lead time (days): missed, expected 12, got null
- test-38-fr.pdf, Valid until: missed, expected "2027-05-21", got null
- test-38-fr.pdf, Payment terms: missed, expected "un tiers d'acompte, solde 30 jours après livraison", got null
- test-39-en.jpg, Currency: missed, expected "USD", got null
- test-39-en.jpg, Unit price: missed, expected 12.84, got null
- test-39-en.jpg, Quantity: missed, expected 40, got null
- test-39-en.jpg, Lead time (days): missed, expected 28, got null
- test-39-en.jpg, MOQ: missed, expected 12, got null
- test-39-en.jpg, Valid until: missed, expected "2027-03-10", got null
- test-40-fr.pdf, Total price: missed, expected 1848.75, got null
- test-40-fr.pdf, Valid until: missed, expected "2027-05-05", got null
- test-40-fr.pdf, Payment terms: missed, expected "paiement d'avance", got null
