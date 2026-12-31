# Quotation test set

Measures how well the app reads supplier quotations, against known correct values.

| Folder | Content |
|---|---|
| `synthetic/` | Seven fictional quotations written and labelled by hand |
| `synthetic/dev/`, `synthetic/test/` | 20 and 40 fictional quotations from `generate.mjs`, labelled from the data they were built from |
| `conflicts/` | What the supplier typed and the RFQ asked for each generated document, with planted conflicts and consistent controls |
| `baseline/` | A reader without a model, for comparison |
| `results/` | Committed runs, a report for each, and `results.json` with all numbers |
| `private/` | Real documents. Git ignores it |

**Everything committed here is synthetic. It says nothing about accuracy on real supplier documents.** For that, use `private/`.

## Results so far (31 December 2026, synthetic only)

Documents with all eight values right, with 95% Wilson intervals:

| Reader | dev (n = 20) | test (n = 40) |
|---|---|---|
| Always blank | 0 | 0 |
| Text layer and regular expressions | 9 (26% to 66%) | 0 (0% to 9%) |
| The same, digital PDFs only | 9 of 10 (60% to 98%) | 0 of 20 (0% to 16%) |
| Prompt v1 | 12 (39% to 78%) | 28 (55% to 82%) |
| Prompt v2 | 19 (76% to 99%) | not run |
| Prompt v3 | 18 (70% to 97%), again with one model only: 19 (76% to 99%) | 32 (65% to 90%) |
| Prompt v4, current | 20 (84% to 100%) | **33** (68% to 91%) |

- **v3 is not proven better than v1.** On `test`, 8 documents became right and 4 became wrong (exact McNemar p = 0.39). Both have 4 wrong totals. The runs also used different models: v1 the preview of Gemini 3.1 Flash-Lite, v3 its successor.
- **New in v3: three totals were read with the 8.1% tax included** (test-03, 14 and 22), where the label is the total before tax. The line check notices two of them. This was seen in `test`, so a fix needs new test documents.
- v2 and v3 were made from errors seen on `dev`, so their `dev` figures are too good. Do not quote them as accuracy.
- An earlier v1 run on `dev` gave 11 of 20. It is not committed: the harness did not yet use the fallback model, so two calls that hung counted as unread. Expect a document or two of difference between runs.
- v1 took a subtotal for the total when a discount or delivery followed, missed lead times written as words, and obeyed a line in the document that told it which currency and quantity to report. v3 has no such error on `dev`.
- Both v3 errors on `dev` come from the older fallback model, after the first model did not answer in time. Since then the app asks the first model twice, after 20 seconds each. That change is not measured.
- v1 on `test` also reported late payment interest as payment terms in 5 documents that state none. This was seen only in `test`, so the prompt was not changed for it. v3 does it in 3.
- Time per document: median 1.6 s for v1 on `dev`, 1.9 s for v3, and 3.2 s for v3 on `test`. When a call hangs, the reading took 31 to 62 s.
- Cost at paid prices: about $0.66 per 1000 one or two page documents for v1, $0.90 to $0.99 for v3, which also reads the price lines. Prices are in `lib/quotation-scoring.ts` with their source and date.

### Total before tax: `quotation-v4`

v3 has one place for a total and an instruction to prefer the one before tax. In three `test` documents it still copied the last line, "Net à payer, taxe comprise". v4 asks for both totals separately, and code takes the one before tax when it is printed.

`synthetic/tax` holds 40 new documents for this: other words for the totals, and the total before tax is not in bold in 30 of them. In the other 10, only a total with tax is printed, and that is the right answer. Fixed on 2026-12-30, before any run on them. v4 stays if all of these hold, with v3 and v4 on the same model:

1. fewer wrong or missed totals than v3 on `tax`,
2. in the 10 documents with only a total with tax, at most one more wrong or missed total than v3,
3. on `dev` and `test` together, at most one fully correct document fewer than v3. Both sets have been seen, so they only show whether something else broke.

If v3 makes fewer than 3 errors in totals on `tax`, the set cannot show a gain, and that is the result.

**Result, 2026-12-31: v4 stays.** One run each, every document read by `gemini-3.1-flash-lite`, none unread:

| | v3 | v4 |
|---|---|---|
| Wrong or missed totals on `tax` (n = 40) | 3 | 0 |
| The same, in the 10 documents with only a total with tax | 0 | 0 |
| Fully correct on `tax` | 33 | 35 |
| Fully correct on `dev` and `test` together (n = 60) | 51 | 53 |

- All three rules hold, but 3 against 0 is little evidence: exact McNemar p = 0.25, and v3 made only just enough errors for the rule to apply.
- v3 had four wrong totals on `test` (03, 07, 14 and 22). v4 reads all four right, and gets one wrong that v3 had right: test-10.
- v4 leaves the unit price and quantity of a single-item quotation empty a little more often: 3 documents against 2 on `tax`, 4 against 3 on `test`. The price lines were read in most of them, so code could fill both in. That is not done. Until then a unit price or quantity typed differently in the form goes unnoticed there.
- With the total read right, correct documents are no longer flagged by mistake: v3 flagged 3 of 40 on `tax` and 3 of 32 on `test`, v4 none.
- v4 still reports late payment interest as payment terms in 2 `tax` and 3 `test` documents, as v3 does.

Conflict checks on consistent documents flagged by mistake, and on wrong sums over several lines:

| | dev | test |
|---|---|---|
| False alarms, correct values, without price lines | 5 of 16 | 8 of 32 |
| False alarms, correct values, with price lines | 0 of 16 | 0 of 32 |
| False alarms, values read by the model | v1: 8, v3: 1, v4: 0 of 16 | v1: 10, v3: 3, v4: 0 of 32 |
| Wrong sum over several lines found, without price lines | 0 of 2 | 0 of 4 |
| The same, with price lines | 2 of 2, also when read by v3 | 4 of 4, also when read by v3 |

The app stores the price lines with the document and passes them to `checkDocument`. Documents read before that have none and use the older check.

### What the generated documents can show

- They show which kinds of mistake happen, whether a change fixes them, and whether the rules catch a planted conflict.
- They do not show how often mistakes happen in practice. The layouts are clean and few, the noise is computed, every price is plausible, and one person wrote all the wording.
- `dev` and `test` differ in suppliers, products, layouts and wording. The regular expressions know the wording of `dev`, so their 0 on `test` shows that such rules do not carry over to new wording, not that no rule could.
- Several conflict cases use the same document, so their intervals are too narrow.

### Working with them

```
bun run evals/quotations/generate.mjs --check
bun run scripts/score-quotations.mjs evals/quotations/synthetic/test --conflicts evals/quotations/conflicts/test.json --out evals/quotations/results/test-v3 --compare evals/quotations/results/test-v1/predictions.json
uv run --with pypdf==7.4.2 evals/quotations/baseline/regex_reader.py evals/quotations/synthetic/dev evals/quotations/results/dev-regex/predictions.json
bun run evals/quotations/summarise.mjs
```

The first checks that labels and cases still match the generator, the second is the test run (40 calls), the third runs the baseline and the last updates `results.json`. `generate.mjs` without options draws the documents again, which needs Windows and Edge; another browser version changes the files, and old predictions are then refused.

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

All eight values are required. Use `null` when the document does not state one. `lines` is optional: the priced lines, and the discounts (negative) and charges that lead to the total, as in the generated labels. `meta` and everything in it is optional: `format` is `pdf` (digital), `scan` (scanned PDF) or `image` (photo or screenshot), `source` is `real` or `synthetic`, and `hiddenInstructions` is true when the document contains text aimed at an AI. `layout` is a free word for grouping. Use initials or a letter for `annotator`.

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

This calls the model once per document, more often when a call fails, which costs a little credit and needs `GOOGLE_GENERATIVE_AI_API_KEY`. It writes `results/<time>/` inside the folder, with `predictions.json`, `report.md` and `report.json`. All three repeat what the documents say, so the script refuses to run on documents not labelled `synthetic` unless git ignores that place.

Score the same predictions again, offline and free, for example after correcting a label:

```
bun run scripts/score-quotations.mjs evals/quotations/private/dev --predictions evals/quotations/private/dev/results/<time>/predictions.json
```

Add `--conflicts <file>` to run the checks on cases like those in `conflicts/`, and `--out <folder>` to choose where the results go.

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

**Baselines.** The report shows what always answering "not stated" would score. `baseline/regex_reader.py` reads the PDF's text with simple rules. It runs apart from the app, so the app needs no PDF library, and it cannot read scans or photos: judge it on the digital PDFs.
