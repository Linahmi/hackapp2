# Protocol: reading unfamiliar documents

Written 2026-12-29, before any model run on this data. Changes go at the end, with the reason.

## Question

How well does Procora's way of reading a document work on layouts it was never tuned on, with labels nobody on this project wrote? Does checking the arithmetic and asking again help?

## Data

[VRDU ad-buy forms](https://github.com/google-research-datasets/vrdu), commit `04a4df7`: 641 public US political advertising orders and invoices. **Public data, not quotations.** Nine header fields and repeated rows (channel, programme, start, end, amount).

Official split `unk_template-train_200-...-SD_0`. Its test layouts never appear in training.

| Part | Documents | Use |
|---|---|---|
| train | 200 | Look at, tune the prompt (on 30 of them) and the text rules (on all) |
| valid | 100 | Not used here. Kept for experiment 2 |
| test | 159 | Once per finished reader |

Only counts of the test part have been looked at.

## Readers

- **Rules**: the text recognition that comes with the dataset, plus regular expressions. No model.
- **Model**: the model, settings and time limits of the app's quotation reader, with a schema for these fields. One call.
- **Model with line check**: when the rows it read do not add up to the total it read, it is asked once more and told the difference. The second answer is kept only if its rows add up. In the labels of the training part, rows add up to the total in 118 of the 134 forms that have a total and an amount for every row (88%).

The prompt also asks for a confidence per value. It is not used here, only stored for experiment 2.

## Scores

Two sets, always shown together:

1. **Official**: the matching rules of the dataset's own scorer (header fields, and all fields together).
2. **Repaired rows**. The official scorer counts a row as wrong when its fields are listed in another order than in the label, and lets one answer match several rows. Labels also contain broken text (`02/13/`, `/20`). Here a row is right when every labelled field is right, in any order and capital letters or not, one answer per row, and a cut-off date in the label is compared on what is left of it. **Dates and amount** counts rows on those fields only, because programme names are partly a matter of taste.

Main scores: official F1 on header fields, repaired F1 on rows. Intervals: 95%, resampling documents 2,000 times, paired for differences.

## Decision rules, fixed now

- The line check is worth it if repaired row F1 rises with an interval above zero **and** it adds at most half the calls.
- The published results (LayoutLMv2, 200 training documents: micro F1 46.3, macro 86.9) are context, not a contest: they average three splits, need training and use the order-sensitive scorer.

## Damaged copies

40 test documents, drawn with a fixed seed from those with two pages or more and a labelled total. Pages become images at 150 dpi, then:

| Copy | Change | What it asks |
|---|---|---|
| image | nothing else | Does losing the text layer matter? |
| blur | Gaussian blur, radius 1.5, and JPEG quality 30 | Bad scans |
| tilt | turned by 3 degrees | Bad scans |
| missing page | last page removed, and its labels with it | Are values invented? |
| wrong total | every printed total covered and replaced by one 10% higher | Is the printed value reported, and does the line check notice? |

## Known limits, before starting

- The model may have seen these public forms, or this dataset, in training. That cannot be checked.
- One kind of form in English and dollars. No unit price, currency, validity or payment terms, so nothing here says how well those are read.
- The labels were made on recognised text, so a perfect reader cannot reach 100.

## Frozen on 2026-12-30, before the test run

The prompt stays `ad-buy-v1`. On the 30 practice forms it read 32 header values that the labels do not have, 14 of them agencies. All 32 are printed on the form. A prompt that avoids them would only copy gaps in the labels, so it was not changed. The official scores count these values as wrong.
