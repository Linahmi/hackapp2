# Supplier study: will the next order be late?

**Data source: public**, one anonymised company in 2018, **and simulated**, where the true rate is known. Nothing here is validated on Procora users. The design, the success rule and every change are in [PROTOCOL.md](PROTOCOL.md). All numbers are in [results.json](results.json).

## Answer

**Shrinkage is the only method that met the success rule.** It pulls a short history towards what is usual for suppliers. On public data its Brier score is 0.1586, against 0.1605 for the plain average: -0.0019, with a 95% interval of [-0.0026, -0.0013]. Lower is better.

**The gain is in short histories.** With 0 to 5 known orders it is -0.044 [-0.059, -0.030]. With 21 or more it is -0.0002, which is nothing in practice, and 89% of the test orders are in that group.

**Following change did not pay off on the public data.** Decay, change-point detection and LightGBM do not clearly beat a plain average there. In the simulation they do, which mostly shows that the simulator contains the changes they look for. Shrinkage alone is slow to notice a real change, so this choice has a price.

## Public test

15,816 orders from 1,178 suppliers, 8 October to 22 December 2018. An order is late when goods are still missing 25 days after it was created. Intervals are 95%, resampling suppliers.

| Method | Brier | minus plain average | minus decay | 0-5 known orders | 6-20 | 21+ | Log loss | Calibration error |
|---|---|---|---|---|---|---|---|---|
| Global rate | 0.2261 | +0.0656 [0.0537, 0.0787] | +0.0645 [0.0521, 0.0777] | 0.318 | 0.288 | 0.217 | 0.646 | 0.065 |
| Plain average | 0.1605 | | -0.0011 [-0.0033, 0.0010] | 0.274 | 0.163 | 0.156 | 0.504 | 0.074 |
| Last 10 | 0.1706 | +0.0101 [0.0049, 0.0155] | +0.0090 [0.0050, 0.0133] | 0.274 | 0.164 | 0.167 | 0.578 | 0.090 |
| Decay, half-life 50 (best simple method on validation) | 0.1617 | +0.0011 [-0.0010, 0.0033] | | 0.274 | 0.163 | 0.157 | 0.510 | 0.075 |
| **Shrinkage** | 0.1586 | **-0.0019 [-0.0026, -0.0013]** | -0.0030 [-0.0052, -0.0011] | 0.229 | 0.161 | 0.156 | 0.489 | 0.068 |
| Shrinkage with decay, half-life 50 (best on validation) | 0.1595 | -0.0011 [-0.0034, 0.0011] | -0.0022 [-0.0029, -0.0016] | 0.229 | 0.161 | 0.157 | 0.492 | 0.067 |
| Change points, hazard 1/500 | 0.1600 | -0.0005 [-0.0041, 0.0029] | -0.0016 [-0.0039, 0.0006] | 0.230 | 0.161 | 0.157 | 0.495 | 0.071 |
| LightGBM | 0.1607 | +0.0002 [-0.0013, 0.0017] | -0.0010 [-0.0024, 0.0004] | 0.232 | 0.163 | 0.158 | 0.493 | 0.055 |

Only 541 test orders have 0 to 5 known orders, 1,192 have 6 to 20.

## Simulated test

100 worlds per regime, 60 suppliers each. Brier score, averaged over short, medium and long histories. The oracle knows the true rate, so nothing can do better.

| Regime | Plain average | Decay | Shrinkage | Shrinkage with decay | Change points | LightGBM | Oracle |
|---|---|---|---|---|---|---|---|
| Stable | 0.197 | 0.199 | **0.178** | 0.178 | 0.178 | 0.180 | 0.168 |
| Abrupt | 0.222 | 0.213 | 0.204 | 0.196 | 0.195 | **0.192** | 0.178 |
| Gradual | 0.193 | 0.189 | 0.176 | 0.172 | **0.172** | 0.172 | 0.158 |
| Seasonal | 0.201 | 0.198 | 0.186 | 0.183 | 0.183 | **0.178** | 0.151 |
| Few orders | 0.193 | 0.194 | **0.176** | 0.176 | 0.176 | 0.178 | 0.165 |
| Rare bad suppliers | 0.107 | 0.107 | 0.103 | 0.105 | 0.104 | **0.097** | 0.089 |
| Streaks | 0.173 | 0.167 | 0.166 | 0.162 | 0.160 | **0.154** | 0.127 |
| Temporary shock | 0.205 | 0.205 | 0.186 | 0.185 | 0.185 | **0.184** | 0.166 |
| **Mean** | 0.1864 | 0.1839 | 0.1717 | 0.1698 | 0.1692 | 0.1668 | 0.1503 |
| Mean, minus plain average | | -0.0025 [-0.0025, -0.0024] | -0.0147 [-0.0150, -0.0144] | -0.0166 [-0.0169, -0.0163] | -0.0172 [-0.0175, -0.0169] | -0.0196 [-0.0199, -0.0193] | -0.0361 [-0.0365, -0.0356] |

The global rate (mean 0.1851) and the last 10 (0.1876) are in results.json. These intervals are narrow because worlds are cheap to simulate. They say nothing about how close the simulator is to real suppliers. LightGBM also trained on the same eight regimes, an advantage no real app has.

**Noticing a change** (simulated jump of 0.4):

| Method | Median orders to notice | More than 0.2 off when nothing changed |
|---|---|---|
| Plain average | 38 | 1.1% |
| Last 10 | 5 | 12.0% |
| Decay | 9 | 2.4% |
| Shrinkage | 42 | 0.4% |
| Shrinkage with decay | 12 | 0.8% |
| Change points | 9 | 1.1% |
| LightGBM | 3 | 3.4% |

**As an alarm, the change-point method lost to a simple rule.** Both were set to disturb about 10% of stable suppliers. Comparing the last 10 orders with all earlier ones found 77% of the jumps within 40 orders, the change-point alarm 47%, with a similar delay (10 and 9 orders). Both are fooled by streaks: 62% and 80% of those suppliers raise an alarm although their long-run rate never changes.

## How solid is it?

- **Part of the gain is a better first guess.** Without any history, the plain average falls back on the late share of all orders, about 27%. But 63% of first test orders were late: large, regular suppliers dominate the share. Shrinkage starts from the typical supplier, 39%. That explains about a third of the total gain. For 1 to 5 known orders it still wins by 0.035 [0.018, 0.053].
- **The fitted prior is weak**: 0.48 late and 0.75 punctual orders, so little more than one imaginary order.
- **Shrinkage or shrinkage with decay is not settled.** Their test difference is 0.0008 [-0.0012, 0.0030]. With late at 14 or 45 days, both beat the plain average, and so does LightGBM. Shrinkage is the only one that does at all three limits.
- **The gain depends on who counts.** With every supplier counted equally, it is -0.014 [-0.018, -0.010].
- **December breaks everything.** 54% of its orders were late, against 24% in October. Every method scores 0.25 or worse, close to a coin flip.
- **All forecasts are too low on test**, because 33% of the orders were late, against 28% in training. When shrinkage said 4%, 9% were late.
- **The 90% ranges are too narrow.** For a supplier's next 10 orders they contained the real number 81% of the time with shrinkage and 84% with the last 10. Only 12 of these cases had a short history, so the ranges are untested where they matter most.
- **After a change the ranges are wrong.** In the simulation they hold for stable suppliers (90 to 93%). After 50 orders with a jump on the way, the shrinkage range contains the true rate only 22% of the time, the change-point range 68%.
- **The best hazard was the lowest offered**, 1/500, which nearly switches change detection off. Validation also chose a long half-life, 50 orders.

Leakage checks: estimates and LightGBM inputs do not change when later outcomes are removed or altered, and an outcome only counts 25 days after its order. Each estimator matches a value worked out by hand, and the change-point probabilities sum to one.

## Limits

- One company, one year. History starts in January 2018, so slow change and yearly seasons cannot be seen. Nobody knows which suppliers really changed.
- The log has no promised delivery date. Late means slower than 25 days, which can be normal for a slow product. A supplier's rate partly describes what it sells.
- Orders arrive in batches, 40% share supplier and day with another one. The methods treat them as independent, which makes the ranges too narrow. The intervals of the comparison resample whole suppliers, so they account for it.
- Known orders lag by 25 days. No method accounts for what may change in between.
- Seven methods were compared without a correction for multiple comparisons.
- The simulator was written for this study, with outcomes known at once.

Future work: a public dataset with promised and actual dates, such as the USAID SCMS delivery history. Its source is offline and its terms are unconfirmed, so it was not used.

## How change-point detection works here

It keeps a probability for every possible number of orders since the last change. Each new outcome raises the runs that predicted it well. Then each run either goes on, or ends with a small fixed probability (the hazard) and the supplier starts again from the prior. The forecast is the average over all runs.

## What this means for Procora

**Use shrinkage.** It is the simplest method that passed, and no other method was clearly better on public data. It is one line, `(a + late) / (a + b + n)`, with a range from the matching Beta distribution. It must not be sold as detecting change.

**Where it fits today**: Procora does not record deliveries, so it cannot predict late ones yet. `lib/supplier-knowledge.ts` has two shares of the same form, RFQs answered and documents that differ. Using shrinkage there is a reasonable transfer, but this study did not test it. The medians (answer time, lead time) are not shares and stay as they are.

**What integrating it takes:**

1. Compute `a` and `b` from the buyer's own suppliers. Do not copy the values of this study. With few suppliers, use a weak default and say so.
2. A small function for the 90% range, with the counts still shown beside it: "2 of 3, likely between ...".
3. An RFQ counts as unanswered only after a fixed number of days, otherwise recent ones look worse than they are.
4. To predict lateness: record the promised and the actual delivery date of each order.
5. If a change should be flagged, compare the last 10 records with the earlier ones, from 20 records on. Expect false alarms.

## Reproduce

Needs [uv](https://docs.astral.sh/uv/) and Python 3.14. Get the log as described in the [ranking study](../ranking/README.md#reproduce), whose `data.py` is reused.

```
uv run drift.py <data folder> --final
```

This took 9 minutes on a busy machine and writes `results.json`. Without `--final`, the test data is not touched. `uv run pytest` runs the tests on fictional data, without the dataset.

## Data

van Dongen, B.F. (2019). *BPI Challenge 2019*. 4TU.ResearchData. Dataset. https://doi.org/10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1. Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Order lines were grouped into 75,964 orders, of which 1,665 were cancelled within 25 days and left out. The dataset is not in this repository.
