# Quotation test set

`synthetic/` holds fictional quotations written for this project. They catch regressions; they say nothing about accuracy on real supplier documents.

Put real ones, with their labels, in `private/` (ignored by git). Use only documents you may legally use, and remove personal data first.

Each document needs a JSON file of the same name with the correct value for every field, and `null` when the document does not state it. When both are printed, `totalPrice` is the amount before VAT. `leadTimeDays` is in calendar days: 10 working days is 14, 6 weeks is 42.

```
bun run scripts/score-quotations.mjs evals/quotations/private
```
