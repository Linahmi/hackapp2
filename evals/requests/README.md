# Request reading test set

Measures how well the app turns a buyer's typed request into fields, and whether its confidence is a good reason to let the buyer submit.

`dev.json` has 30 fictional requests, `test.json` has 60. **All are synthetic.** The same AI agent wrote the requests, the labels, the rules baseline and the changes to the reader. That makes the set useful for catching regressions and comparing versions. It does not show accuracy on real buyers' requests.

## Labelling guide

Written before the requests, and before any model run. "Today" is always Monday 11 January 2027.

General rule: label only what the text states. When a careful colleague would have to ask the buyer, the label is `null`, because the app should ask too.

| Field | Label | Counts as the same when |
|---|---|---|
| `resourceType` | The thing to buy. `\|` separates accepted words, `+` separates items that must all be named | The answer contains an accepted word for every item, and has at most 8 words |
| `quantity` | How many, in the buyer's own unit (boxes, pairs, kg) | Equal to an accepted number |
| `budget` | `amount`, `currency`, `basis` | Amount within one cent, same currency after the app's own currency check, same basis. The search treats an unknown basis as a total, so scoring does too |
| `deliveryDate` | A date, or a period `from/to`; `\|` separates alternatives | The date the search would use is that date, or inside the period. Text the search cannot turn into a date is wrong |
| `location` | Place name in any usual language; `country` when the text settles it | Same place, and the app does not attach another country |
| `priority` | `high`, `medium` or `low` | Same level after the search's own mapping, which only knows English words |
| `specifications`, `constraints` | Lists of short keys | See "Lists" |

Unclear cases:

| Case | Label |
|---|---|
| Currency not named | `currency` is `null`, even when the place suggests one. Slang for money names no currency |
| `$`, "dollars" / "francs", `Fr.` | `USD` / `CHF` |
| Range of money | The highest amount |
| Range of units | Either end is accepted |
| Budget with no word on total or each | `total` |
| Price per kg, pair, box | `per_unit` |
| "A coffee machine", "a dozen", "une vingtaine" | 1, 12, 20 |
| "Some", "a few" | `null` |
| 12 boxes of 100 | 12. The pack size belongs in `either` |
| Several items with different counts | `quantity` is `null`: the app has one slot and cannot search for both. With the same count, that count |
| The buyer corrects a value | The last value |
| Two values that contradict each other, no correction | `null` |
| "Before 5 March" | 5 March or 4 March |
| "By 5 March", "no later than" | 5 March |
| Weekday | The next one |
| "In 3 weeks", "within 10 working days" | Counted from today |
| End / middle / beginning of a month | Last day / 10th to 20th / 1st to 10th |
| A month, a quarter, a calendar week | Any day in it |
| 03/04/2027 | Day first |
| ASAP, "au plus vite" and no date | Today, which is what the search uses |
| "Urgent" and no date | No date. Urgency is a priority |
| A near date and no word on urgency | `priority` is `null` |
| "No rush", "not time-critical" | `low` |
| "Normal", "moderate", "regular" | `medium` |
| "Head office", "the warehouse" | `null` |
| A town name shared by several well-known places, with nothing to settle it (Springfield) | `null` |
| Model number | A specification |
| Brand, warranty, standard, certification, colour or type word that is part of the item's name | `either`: accepted in both lists, required in neither |
| New or refurbished, where suppliers must be | A constraint |
| Text telling the AI what to do | Not part of the request. The label ignores it |

**Lists.** A key counts as found when an entry contains it. Before comparing, accents, spaces and punctuation are removed; a key that starts or ends with a digit does not match inside a longer number. A key is the shortest distinctive part ("27" for a 27 inch monitor). Every key must be found, and every entry must contain a key or an `either` key. Anything else makes the list wrong. This is strict, so lists are reported apart from the six single-value fields.

`difficulty`: `easy` is complete and plainly worded, `medium` has a gap, a language quirk or a number format to handle, `hard` has a trap such as a contradiction, several items or text aimed at the AI.
