# Simulation: when does learning from clicks beat the fixed rules?

**All data is simulated**, buyers included. Nothing here says how real buyers behave. The design was committed before the first run, and every change is in [PROTOCOL.md](PROTOCOL.md). All numbers are in [results.json](results.json).

## Answer

**In this simulation, learning beats the rules only when buyers want something clearly different from them, and then after 100 to 1,000 lists, depending on the learner.** Five learners were tried on seven invented buyers.

- **If the rules already fit the buyer, learning cannot help much.** Below 300 lists every learner was worse. At 3,000 the best were 0.005 better, which is too small to matter.
- **If the buyer cares about other things**, three or four of the five win at 300 lists of 10 actions, which hold about 650 acts and dismissals. By 3,000 the best remove 70% to 90% of the regret of the rules.
- **If clicks follow ease instead of value, learning does great harm.** More data does not help, while the number of clicks goes up. The click log looks like a success.
- **The more careful methods are not the safer ones.** Correcting for position needed 1,000 lists or more. A plain logistic regression on raw clicks lost least when the rules were right, but it stops at a third to a half of the possible gain.

So the rules should stay in charge. What matters first is a measure of value other than clicks.

## Results

**Regret** is how much worse an order is than the perfect one: the utility of what the buyer looks at, in standard deviations. Lower is better. 60 simulated worlds for each buyer, each judged on 2,000 new lists.

| Buyer | Random | Oldest first | Delay rate x value | **Current rules** |
|---|---|---|---|---|
| a. Like the rules | 0.691 | 0.439 | 0.422 | **0.010** |
| b. Other weights (mostly urgency) | 0.644 | 0.224 | 0.605 | **0.089** |
| c. Money matters when the supplier is often late | 0.709 | 0.449 | 0.181 | **0.143** |
| d1. Changes from a to b midway | 0.645 | 0.225 | 0.605 | **0.087** |
| d2. Changes from b to a midway | 0.692 | 0.443 | 0.421 | **0.010** |
| e. As b, but clicks what is on top without judging | 0.644 | 0.224 | 0.605 | **0.089** |
| f. As a, but does the easy tasks first | 0.691 | 0.439 | 0.422 | **0.010** |

Regret of each learner **minus** that of the rules, with 95% intervals over worlds. Negative is better than the rules. Bold means it beats the rules by the protocol: interval below zero and a gain of at least 5% of the regret of a random order, about 0.035. For a, d2 and f the rules are only 0.010 from perfect, so **no learner could pass there**. In those columns, look at how much is lost.

**300 logged lists**

| Learner | a | b | c | d1 | d2 | e | f |
|---|---|---|---|---|---|---|---|
| Logistic, raw clicks | -0.002 [-0.003, -0.001] | **-0.045 [-0.047, -0.043]** | **-0.042 [-0.046, -0.038]** | -0.014 [-0.017, -0.011] | +0.009 [0.008, 0.011] | -0.027 [-0.030, -0.025] | +0.179 [0.171, 0.186] |
| Logistic, acted against dismissed | +0.035 [0.030, 0.040] | **-0.052 [-0.057, -0.047]** | **-0.041 [-0.051, -0.032]** | -0.024 [-0.032, -0.015] | +0.083 [0.075, 0.092] | **-0.050 [-0.055, -0.044]** | +0.689 [0.659, 0.718] |
| LambdaMART, raw clicks | +0.018 [0.017, 0.019] | **-0.044 [-0.046, -0.041]** | -0.027 [-0.031, -0.023] | -0.018 [-0.021, -0.015] | +0.032 [0.030, 0.034] | **-0.032 [-0.035, -0.030]** | +0.150 [0.143, 0.157] |
| LambdaMART, corrected | +0.087 [0.080, 0.094] | -0.005 [-0.013, 0.004] | -0.004 [-0.014, 0.007] | +0.004 [-0.006, 0.014] | +0.140 [0.129, 0.151] | -0.009 [-0.017, -0.001] | +0.764 [0.737, 0.792] |
| Thompson sampling | +0.037 [0.032, 0.043] | **-0.049 [-0.054, -0.044]** | **-0.050 [-0.058, -0.042]** | -0.023 [-0.030, -0.015] | +0.095 [0.087, 0.102] | -0.031 [-0.037, -0.026] | +0.689 [0.656, 0.723] |

**3,000 logged lists**

| Learner | a | b | c | d1 | d2 | e | f |
|---|---|---|---|---|---|---|---|
| Logistic, raw clicks | -0.005 [-0.006, -0.004] | **-0.049 [-0.050, -0.048]** | **-0.046 [-0.049, -0.043]** | -0.019 [-0.021, -0.018] | +0.006 [0.005, 0.007] | -0.032 [-0.032, -0.031] | +0.171 [0.165, 0.176] |
| Logistic, acted against dismissed | -0.004 [-0.007, -0.002] | **-0.082 [-0.084, -0.080]** | **-0.092 [-0.098, -0.086]** | **-0.056 [-0.059, -0.053]** | +0.041 [0.038, 0.043] | **-0.078 [-0.080, -0.076]** | +0.671 [0.651, 0.692] |
| LambdaMART, raw clicks | +0.005 [0.004, 0.005] | **-0.053 [-0.054, -0.051]** | **-0.039 [-0.042, -0.036]** | -0.026 [-0.028, -0.025] | +0.018 [0.017, 0.019] | **-0.040 [-0.041, -0.039]** | +0.148 [0.143, 0.153] |
| LambdaMART, corrected | +0.026 [0.024, 0.028] | **-0.070 [-0.072, -0.067]** | **-0.059 [-0.064, -0.053]** | **-0.054 [-0.057, -0.051]** | +0.074 [0.070, 0.078] | **-0.070 [-0.072, -0.067]** | +0.745 [0.735, 0.755] |
| Thompson sampling | -0.001 [-0.004, 0.001] | **-0.082 [-0.084, -0.080]** | **-0.102 [-0.108, -0.095]** | **-0.059 [-0.062, -0.056]** | +0.066 [0.063, 0.069] | **-0.075 [-0.078, -0.073]** | +0.672 [0.654, 0.689] |

Lists needed before a learner beats the rules and keeps doing so (30, 100, 300, 1,000 and 3,000 were tried):

| Learner | b | c | d1 | e | a, d2, f |
|---|---|---|---|---|---|
| Logistic, raw clicks | 100 | 300 | never | never | never |
| Logistic, acted against dismissed | 300 | 300 | 1,000 | 300 | never |
| LambdaMART, raw clicks | 300 | 1,000 | never | 300 | never |
| LambdaMART, corrected for position | 1,000 | 1,000 | 1,000 | 1,000 | never |
| Thompson sampling | 300 | 300 | 1,000 | 1,000 | never |

The protocol allows a trial only from a size where a learner wins in b and c and does not lose in a. That is 300 lists for logistic regression on raw clicks and 3,000 for logistic regression on decisions and for Thompson sampling. Neither LambdaMART gets there. **All of them still fail in d2 and f.**

## Where learning lost

- **Little data.** At 30 lists nothing beat the rules, and the careful methods lost badly: by 0.20 to 0.30 for buyer a.
- **Easy tasks (f).** With 3,000 lists, regret goes from 0.010 to between 0.16 and 0.76, where a random order has 0.69. Acts per list rise from 1.41 to between 1.69 and 1.88. Learners that ignore position do less harm, probably because they copy more of the rules' order.
- **Changed preferences (d2).** Old clicks keep pulling the order the wrong way: +0.006 to +0.074 at 3,000 lists. No learner here forgets.
- **Exploration.** For buyer b, Thompson sampling is worse than the rules while it learns (+0.079 on average over the first 100 lists), even at 300, and ahead at 1,000 (-0.044). For buyer a the cost is never earned back.

## What went against expectations

- **Trees did not win where money and delay interact (c).** Linear Thompson sampling did best (-0.102), corrected LambdaMART reached -0.059.
- **Breaking the position model (e) barely hurt the correction:** -0.070, the same as in b. Raw clicks suffered more. This is one form and strength of trust bias, so it does not prove the correction robust.
- **"Delay rate x value", the best simple rule of the [ranking study](../ranking/README.md), lost everywhere**, even in c (+0.038 [0.025, 0.051]), because it ignores urgency.
- **Raw clicks do well early partly by luck of the setup.** The log is in the rules' order, so learning from it without correction leans towards the rules. That helps with few lists and when the rules are right, and limits the gain when they are not.

## Can old logs judge a new order?

Estimated acts per list, buyer b, 3,000 logged lists, 300 repetitions. "Small change" lets the weights 10/70/20 choose inside pairs of neighbours (truth 1.860). "Full change" sorts by those weights (truth 1.898). The rules get 1.840. Coverage should be 95%.

| Log | Estimator | Small: bias | SD | Coverage | Full: bias | SD | Coverage |
|---|---|---|---|---|---|---|---|
| **Today: order never varies** | IPS | -0.596 | 0.019 | 0% | -1.075 | 0.016 | 0% |
| | Self-normalised IPS | +0.012 | 0.023 | 90% | +0.027 | 0.036 | 88% |
| | Doubly robust | -0.003 | 0.021 | 85% | +0.011 | 0.022 | 59% |
| **Neighbours swapped sometimes** | IPS | -0.001 | 0.050 | 95% | -0.477 | 0.049 | 0% |
| | Self-normalised IPS | -0.002 | 0.036 | 96% | +0.021 | 0.055 | 95% |
| | Doubly robust | -0.002 | 0.036 | 95% | +0.007 | 0.038 | 95% |

- **Today's log cannot support this.** The new order puts actions where the log never showed them: 34% of the places for the small change, 68% for the full one. IPS counts those as zero. The other two fill the gap with a guess. Their bias looks small here, but their intervals are too narrow and nothing in the log reveals it. For buyer e, coverage of the doubly robust estimate falls to 27%.
- **Swaps fix the small change, not the full one.** 34% of the places of the full change are still never tried. The near-right answers there rest on the click model.
- **Even then, 3,000 lists are too few.** The small change is worth 0.020 acts per list and the standard deviation is 0.036. As a rough calculation from these figures, not a simulated result, seeing it reliably would take tens of thousands of lists. Comparing both orders on the same lists may need fewer. That was not tried.
- **The estimate is about clicks.** For buyer f it would approve the harmful order.

**Cost of the swaps.** Neighbours form pairs at random and each pair is swapped with probability 0.2. Regret rises by 0.008 (b) to 0.014 (a), about 1% to 2% of the regret of a random order. Acts fall by about 0.005 per list, or 0.3%. The swaps did not make the learners better at 1,000 lists. Their use is judging a new order, and measuring how attention falls with position: with 3,000 swapped lists the typical error is 6% at position 3 and 32% at position 10.

## Limits

- **The same author wrote the simulator, the buyers and the learners.** The factor values, weights, rounding and tiers come from `lib/action-ranking.ts`. How often each situation occurs, how buyers look and click, and all utilities are invented.
- **Flattering for learning:** every list has 10 independent actions, the buyer uses only features the learner sees, the supplier's delay rate is known exactly, and the correction is given the true attention curve. A real count of lists would have to be higher.
- One buyer per log. Mixing users with different wishes was not tried.
- Thompson sampling started from nothing. Starting from the rules' weights should cost less, and was not tried. Its exploration scale was at the lowest value of the tuning grid.
- 35 comparisons per learner, without correction for their number. Intervals are narrow because worlds are cheap to simulate. They say nothing about how well the simulation matches reality.

## What this means for Procora

Conditional on this simulation: **keep the rules, and change what is logged.**

`actions_shown` stores key, kind, position and score today. Add:

1. For each action: the `money`, `urgency` and `blocking` shares, the approval tier, and the supplier's delay rate with the number of orders behind it, as they were at that moment.
2. For each action: `rulePosition`, and `propensity`, the probability that it was shown at its position. Without variation this is always 1.
3. For each list: a list id, and the swap settings (which pairs, which probability).

`action_accepted` and `action_dismissed` should carry the list id. **Dismissals are worth keeping:** they prove that the buyer looked, and the logistic regression that uses only acts and dismissals needs no position model.

4. An **outcome that is not a click**: was the task finished, did the supplier answer, was the deadline met. Without it, case f cannot be told from success.

**When to try learning** (a list here is a distinct list, not a page view):

- Under 300 lists: do not train.
- From 300: compare a logistic regression offline. If it stays close to the rules, stop there: the rules fit.
- From about 3,000, and only if outcomes agree with clicks: a trial beside the rules, using recent data only.
- Turn on the neighbour swaps only when a new order is ready to be judged. Until then they cost a little and teach nothing here.

A buyer who sees a new list each working day makes about 250 a year. For one small team, better rules are the realistic path.

## Reproduce

Needs [uv](https://docs.astral.sh/uv/) and Python 3.14. No data, network or key.

```
uv run study.py --final
```

It took 33 minutes with 5 processes on a busy machine and writes `results.json`. Without `--final` it only tunes, on separate seeds. `uv run pytest` runs the checks: click rates against their closed form, exact IPS by enumeration, doubly robust with a perfect model, swap probabilities, and the scores of real `rankActions` output.
