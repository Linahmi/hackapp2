# Document study: reading forms with unseen layouts

**Data source: public**, [VRDU ad-buy forms](https://github.com/google-research-datasets/vrdu): US political advertising orders, labelled by people outside this project. **They are not quotations**, and nothing here is validated on Procora users. The design was fixed before the test run, in [PROTOCOL.md](PROTOCOL.md). All numbers are in [results.json](results.json). Brackets are 95% intervals, resampling documents.

## Answer

- **The reader copes with unseen layouts far better than text rules**: 81.9% against 64.9% on header fields, and 87.6% against 5.0% on the dates and amounts of the rows.
- **Asking again when the rows do not add up did not help.** It fails its decision rule and is not adopted.
- **Checking the sum is still useful as a warning.** It noticed 31 of 35 false totals, but it also warned on 6 of the same 40 forms when nothing was changed.
- **Bad scans made no measurable difference.** With 40 forms, a drop of several points could have gone unseen.

## Test part, undamaged

159 forms, read once by `ad-buy-v1` with the model of the app's quotation reader. F1 in percent:

| Measure | Text rules | Model | Model with line check |
|---|---|---|---|
| Header fields, official | 64.9 | **81.9** [79.6, 84.2] | 82.1 |
| Rows, dates and amount | 5.0 | **87.6** [83.8, 91.2] | 87.5 |
| Rows, every field (repaired) | 2.8 | **59.1** [50.6, 66.9] | 59.0 |
| All fields, official | 29.4 | **34.8** [31.2, 38.9] | 35.0 |

**The decision rule:** the line check is worth it if repaired row F1 rises with an interval above zero, for at most half as many extra calls.

| Condition | Result | |
|---|---|---|
| Gain on rows above zero | -0.12 points [-0.38, 0.00] | **Failed** |
| At most half as many extra calls | 13 for 159 forms | Passed |

Two more forms added up after the second question, and the rows were no better for it.

Where it goes wrong:

- **Agency: 42%.** On the practice forms, most agencies it gave without a label were printed on the page, so gaps in the labels may explain part of this. That was not checked on the test part.
- **Flight dates: 75 to 76%, station address: 74%.** The total is right most often: 98%.
- **Programme names** explain most of the gap between 59.1% and 87.6%.

## Damaged copies

The same 40 forms in every line, one model answer each. Blur and tilt are compared with the image copy, which differs from them in one thing only.

| Copy | Header fields | Rows, dates and amount | Rows, every field | Change in dates and amount |
|---|---|---|---|---|
| None, the original file | 82.5 | 84.6 | 53.9 | |
| Image, no text layer | 82.2 | 81.7 | 54.2 | -2.9 [-12.0, 7.6] |
| Blur | 80.7 | 84.0 | 55.9 | +2.3 [-2.7, 7.4] |
| Tilt of 3 degrees | 81.9 | 78.8 | 47.2 | -2.9 [-8.9, 3.7] |
| Missing page | 78.4 | 81.5 | 56.6 | other labels |
| Wrong total | 79.0 | 83.4 | 58.4 | other labels |

Every interval includes zero. Tilt is the worst on rows, and its rows failed to add up most often: 16 forms, against 11 for the image copy and 6 for the original file. The protocol set no rule for these counts. On no copy did the second question raise either row score with an interval above zero.

**Missing page: are values invented?** Once. 20 labelled header values, 13 of them totals, lost their label with the page.

- For 12 totals the model wrote the word "null" as a value instead of leaving the field empty. Nothing was invented, but the official score counts it as a wrong answer. Without those words the header score is 80.0, not 78.4. The table keeps the score as planned.
- **For one total it gave $150.00, which is printed nowhere.** It is the sum of the five lines it read, although the prompt forbids calculating. The line check then finds that everything adds up, so it cannot catch this.
- Five values were still printed on another page. Two were left empty.

**Wrong total: is the printed value reported, and is it noticed?** In 5 of the 40 copies the real total was still visible, because of faults in making the copies: on two rotated pages the false total landed elsewhere, and three forms print the total in a place without a label. In the other 35:

- The printed false total was reported in all 35. The model never corrected it silently.
- The line check noticed 31. In the other 4, an amount was missing, so nothing could be added up.
- Asked again, the model never changed its total.

## Time, failures and requests

- Median 15 s per form and 95th percentile 91 s on the test part. Damaged copies: median 19 to 21 s.
- On the test part, 18 of 172 answers came only after a failed attempt, mostly a timeout. In 7 of them the older fallback model answered, and on the copies in 1 to 4 each. So the scores belong to the reader with its fallback, not to one model.
- Every form was read in the end. One second question, on a tilted copy, failed three times.
- Requests, retries included: 207 for the test part, and 79, 60, 80, 72 and 78 for the five copies (image, blur, tilt, missing page, wrong total).

## What not to conclude

- Not that quotations are read this well: these forms have no unit price, currency, validity or payment terms. The app's own test on invented quotations is in [evals/quotations](../../evals/quotations/README.md).
- Not that scans are safe. Blur and tilt were mild and made by software, and 40 forms are few.
- The forms are public, so the model may have seen them in training.

## Repeat it

The dataset states no licence, so neither the forms nor the answers are in this repository. Download the dataset at commit `04a4df7`, then run from this folder:

```
uv run damage.py <ad-buy-form folder> <copies folder>
bun read.mjs <folder with PDFs> <names.json> private/<name>.json --limit <requests>     calls the model
uv run evaluate.py <ad-buy-form folder> test private/test-v1.json --rules private/rules-test.json > <scores.json>
uv run damaged.py <ad-buy-form folder> <copies folder> <scores.json>                    writes results.json
```
