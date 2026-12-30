# Protocol: knowing when a value is wrong

Written 2026-12-29, before any model reading of this data existed. Changes go at the end, with the reason. The data, the reader and the scores are those of [PROTOCOL.md](PROTOCOL.md).

## Question

The reader reports a value. Can we tell when it is wrong, so that a person checks only the doubtful ones? And if we promise "at most 5% errors", does that promise hold on layouts nobody has seen?

## Data

**Public advertising forms, not quotations.** Same split as experiment 1.

| Part | Documents | Use |
|---|---|---|
| train, without the 30 forms used to tune the prompt | 170 | Train the combined signals |
| valid | 100 | Choose the best single signal and every threshold |
| test | 159 | Once |

The dataset says that test layouts never appear in train. It does not say whether valid shares layouts with either. By their label words, test forms are only slightly less similar to the training forms than valid forms are (median 0.82 against 0.83, lowest tenth 0.59 against 0.69), so the change of layout may be mild.

## What is judged

1. **Header values (main)**: every header value the first call reports, before the line check. Wrong means wrong for the official scorer, so a value without a label counts as wrong.
2. **Rows (second)**: every reported row. Wrong means that its dates or amount match no labelled row, one answer per label.

A value the reader did not report cannot be flagged. Their number is given beside the results.

## Signals

Each gives a score from low to high. Nothing uses the labels of the document being judged.

| Single signal | Header value | Row |
|---|---|---|
| Accept all | - | - |
| Stated confidence | What the model says, 0 to 100 | same |
| Second reading | The same model at temperature 1 gives the same value | It contains a row with the same dates and amount |
| Text check | The value stands in the recognised text | Its dates and amount do |
| Arithmetic | The rows add up to the total: yes, unknown, no | same |
| Usual accuracy | Share of right values of this field in train | not used, rows have no field |

| Combination | |
|---|---|
| Checks passed | Second reading + text check + arithmetic, one point each, half for unknown |
| Logistic regression | All signals above, plus agreement with the text rules, the number of rows, and the share of the document's values that the second reading repeats |
| LightGBM | The same inputs |

The two learned ones use fixed settings, chosen now: logistic regression with standardised inputs and C = 1; LightGBM with 100 trees, 7 leaves, at least 30 values per leaf, learning rate 0.05. No tuning, because 170 documents are few.

## Choosing a threshold

A threshold accepts values whose score is at least that high. Values with the same score are accepted or checked together. Three ways to choose it, all on valid:

- **Naive**: the most values with an observed error rate of at most 5% among those accepted.
- **Conformal risk control** (Angelopoulos et al., 2022). Its guarantee needs a loss that never rises when fewer values are accepted. The error rate *among accepted values* does not have that property. So it controls something else: per document, wrong accepted values divided by all reported values. Its promise is "at most 5% of all values are wrong and unchecked", on average.
- **Tested thresholds** (learn then test, Angelopoulos et al., 2021), for the error rate among accepted values. Twenty thresholds are fixed on train scores, predicted by five folds of whole documents for the learned signals. On valid they are tested from strict to lenient, starting where 20% of the train values are accepted, and the first failure ends the test. Test: the upper end of a one-sided 90% bootstrap interval over documents is at most 5%. The bootstrap makes this approximate.

The [phase 4 plan](../../docs/phase-4-plan.md) said that conformal risk control limits the error rate of accepted values. That was imprecise, for the reason above.

## Measures

- **Main: share of values accepted at 5% error**, on test. For every signal, the largest share for which the error rate among accepted values is at most 5%. This compares signals, not thresholds, so it may look at test labels.
- The same at 2% and 10%, and the whole curve.
- For the thresholds chosen on valid: share accepted, error rate among accepted values, and unchecked wrong values as a share of all.
- For scores that are probabilities (stated confidence, usual accuracy, both learned ones): Brier score and calibration error in ten bins.

Intervals: 95%, resampling documents 2,000 times, paired for differences.

## Decision rules, fixed now

1. **A combination is worth it** if on test header values it accepts more at 5% error than the single signal that was best on valid, with an interval above zero.
2. **If more than one is**, the simplest wins: checks passed, then logistic regression, then LightGBM, unless a later one accepts more with an interval above zero.
3. **The promise holds** if the error rate among accepted values, at the tested threshold of the chosen signal, is not clearly above 5% on test (the interval reaches 5% or lower).
4. **It goes into the app** only if 1 and 3 are both met. Otherwise the best single signal is the recommendation, if 3 holds for it.
5. If accepting everything already gives at most 5% errors on valid, 5% separates nothing. The limit then becomes half the error rate seen on valid, decided before test.

## Known limits, before starting

- Some labels are wrong or missing, so a part of the "errors" is not the reader's. This makes 5% harder to reach.
- Two versions of the same order can both be in the data. Documents are resampled as if independent, so intervals may be too narrow.
- The recognised text comes with the dataset. The app has none for a scanned file, only for a PDF with text.
- A second reading doubles the calls. Its value is reported with that cost.
- One kind of form, one model.

## Amendments

**1. Ties for the best single signal (2026-12-29, before any model reading).** A trial run on training forms, with the text rules in place of the model, showed that every single signal can accept nothing at 5% error. The best one is then the one that accepts most at 10%.

**2. Rehearsal with invented readings (2026-12-30, before any model reading of train or valid).** The whole analysis, test part included, ran on readings made from the labels with errors put in by chance. **These are not results.** They only test the code:

| Invented reader (header values) | Expected | Outcome |
|---|---|---|
| About 14% wrong, confidence and second reading tell something | A combination helps | Logistic regression accepts 91% at 5% error, the best single signal 87% |
| About 13% wrong, always 100% confident, second reading identical | Those two signals accept nothing | 0% for both. The text check still works |
| About 1% wrong | The limit becomes half the error rate, little to gain | Limit 1.1%, no combination is worth it |
| Like the first, but about 5% of the readings failed | The study still runs | It does, and counts the unread documents |

No rule, setting or line of code changed after it. The invented errors change a digit, or add a letter when there is none, so the text check finds them more easily than it will find real ones.
