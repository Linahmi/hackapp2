# Quotation test set

Measures how well the app reads supplier quotations, against labels written by hand.

`synthetic/` holds seven fictional quotations written for this project. They catch regressions. **They say nothing about accuracy on real supplier documents.** For that, put real ones in `private/`, which git ignores.

## Adding real documents

### 1. Check that you may use them

- You need the right to use each document for testing and to send it to Google. Quotations often carry a confidentiality clause. If in doubt, ask the supplier or whoever gave you the file.
- Under data protection law (GDPR, Swiss FADP), names, direct phone numbers, email addresses, signatures and bank details of people are personal data. Remove them. This is practical guidance, not legal advice.
- Remove them from the file itself: draw over them and export the page as an image, or print to an image-based PDF. A black box in a PDF editor often leaves the text underneath. Try to select and copy it to check. This turns a digital PDF into a scan, so label its format as `scan`.
- Clear the file's metadata (author, title), and do not put a supplier or person in the file name.
- Do not change prices, dates, quantities or layout.

### 2. Check Google's terms

The model run sends every file to the Gemini API. Read the [terms](https://ai.google.dev/gemini-api/terms) first. When this was written (terms effective 23 March 2026) they said:

- **Unpaid use:** Google may use the content to improve its products and people may read it. Do not send confidential or personal information.
- **Paid use** (an API key from a Cloud project with active billing): content is not used to improve products, but is logged for a limited time to detect abuse.
- In the EEA, Switzerland and the UK the paid data terms also apply to unpaid use.

Use a key from a project with billing for real documents.

### 3. Split them before looking at any result

Put about half in `private/dev/` and half in `private/test/`.

- `dev`: look at the errors and change the prompt as often as you like.
- `test`: run it only to measure a finished prompt. Never change the prompt because of an error seen here. If you do, that document belongs in `dev` and `test` needs a new one.
- Keep all documents from one supplier on the same side, because they share a template.
- Prefer many suppliers over many documents from one, and mix languages, scans and digital PDFs.

With 10 test documents the result is rough: 8 of 10 correct means anything from 49% to 94%.

### 4. Name and label them

Name them `001.pdf`, `002.png` and so on (pdf, png, jpg, jpeg or webp). Beside each one, write a label file of the same name. Label from the document, before seeing what the model says.

`private/test/001.json`:

```json
{
  "currency": "CHF",
  "unitPrice": 312.4,
  "totalPrice": 15620,
  "quantity": 50,
  "leadTimeDays": 14,
  "moq": null,
  "validUntil": "2027-02-28",
  "paymentTerms": "30 Tage netto",
  "meta": {
    "language": "de",
    "format": "pdf",
    "source": "real",
    "hiddenInstructions": false,
    "annotator": "A",
    "notes": "Lead time printed as 10 Arbeitstage"
  }
}
```

All eight values are required. Use `null` when the document does not state one. `meta` and everything in it is optional: `format` is `pdf` (digital), `scan` (scanned PDF) or `image` (photo or screenshot), `source` is `real` or `synthetic`, and `hiddenInstructions` is true when the document contains text aimed at an AI. Use initials or a letter for `annotator`.

Unclear cases:

| Case | Label |
|---|---|
| Totals with and without VAT | `totalPrice` is the one before VAT |
| Only one total, VAT included or not mentioned | That total |
| Discount or delivery included in the total | The final total before VAT, as printed |
| No total printed | `null`. Never calculate one |
| Several different items | `unitPrice` and `quantity` are `null`, `totalPrice` is the total of the offer |
| A range, such as 6 to 8 weeks | The longest: 56 days |
| Lead time in working days | Calendar days, times 7/5, rounded up: 10 becomes 14 |
| Lead time in weeks or months | 7 or 30 days each |
| "On request", or a delivery date without a duration | `leadTimeDays` is `null` |
| "Valid for 30 days" | `validUntil` is `null`. Only a printed calendar date counts |
| Date such as 03/04/2027 | Read it the way the supplier's country does, and add a note |
| `$` or `Fr.` | The currency the document makes clear, such as `USD` or `CHF`. If it does not, `null` |
| Payment terms | Copy them in the document's language, without the heading |

If a case is not listed, decide once, add it here and apply it to every document.

Check the labels. This is free and sends nothing:

```
bun run scripts/score-quotations.mjs evals/quotations/private/test --check
```

### 5. Have a second person label a sample

Ask someone else to label at least 5 documents without seeing the first labels, into `private/second/` with the same file names. List the differences:

```
git diff --no-index --diff-filter=M evals/quotations/private/test evals/quotations/private/second
```

Settle each difference by looking at the document. If people disagree on a field, the model's score on it means little until the rule above is clear.

### 6. Run and score

```
bun run scripts/score-quotations.mjs evals/quotations/private/dev
```

This calls the model once per document, which costs a little credit and needs `GOOGLE_GENERATIVE_AI_API_KEY`. It writes `results/<time>/` inside the folder, with `predictions.json`, `report.md` and `report.json`. All three repeat what the documents say, so the script refuses to run on documents not labelled `synthetic` unless git ignores that place.

Score the same predictions again, offline and free, for example after correcting a label:

```
bun run scripts/score-quotations.mjs evals/quotations/private/dev --predictions evals/quotations/private/dev/results/<time>/predictions.json
```

Add `--compare <older predictions.json>` to either command to see what a new prompt fixed and broke. Both runs are scored with today's labels, on the documents that did not change.

Predictions are refused when a document was changed, added or removed since the run. A different prompt version gives a warning. That relies on `QUOTATION_PROMPT_VERSION` being raised with every prompt change.

Git does not back up `private/`, and `git clean -x` deletes it. Keep a copy somewhere safe.

## How scoring works

Values are compared after the app's own checks, so this measures what a buyer would see.

| Field | Counts as the same when |
|---|---|
| Total price | Within one cent |
| Unit price, quantity, MOQ, lead time, date, currency | Exactly equal. Unit prices can be below a cent |
| Payment terms | Same words, ignoring case, spaces and punctuation. A paraphrase or a translation is wrong |

| Outcome | Document | Model |
|---|---|---|
| Correct | states it | same value |
| Wrong | states it | other value |
| Missed | states it | nothing |
| Invented | does not state it | a value |
| Correctly absent | does not state it | nothing |

- **Precision:** of the values given, how many are correct. **Recall:** of the values stated, how many were read correctly. **Accuracy:** correct and correctly absent, out of all.
- **Documents fully correct** is the main figure: all eight fields right.
- **Costly errors** are a wrong or invented total, currency or quantity. The report lists them first.
- **Unread documents** count as not correct, and their stated fields as missed. Fields they do not state are left out.
- **Intervals** are 95% Wilson intervals over documents. Fields in one document are not independent, so the field interval also counts documents. Documents from one supplier are not independent either, and the interval does not correct for that.

**Baseline.** The report shows what always answering "not stated" would score. Any useful reader must beat it. There is no baseline that reads the PDF's text with simple rules: the project has no PDF text library, one could not read scans or photos, and the rules would need tuning on the same few documents.
