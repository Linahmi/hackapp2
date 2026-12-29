# Protocol: suppliers that change

Written and committed before any estimator was run. Changes are listed at the end, with their date and what had been seen by then.

**Data source: public and simulated.** BPI Challenge 2019 (one anonymised company, one year) and a simulation written for this study. Neither is Procora data.

## Question

A supplier has some past orders. How likely is the next one to be late? Which estimator answers best when the history is short and the supplier may have changed, and which one deserves to be in the app?

## Seen before this was written

For events before 1 July 2018 only: orders per month and per supplier, items per order, and the time from order to last receipt, with the share above 7, 14, 21, 25, 30, 45 and 60 days. Also the published results of the [ranking study](../ranking/README.md), which used the same log up to December, at the level of order lines. No estimator had been run on anything.

## Public data

**Order**: one purchase document. Its lines are those created within a day of the first one. Only lines that need goods count.

**Late**: at least one line, not deleted, has no goods receipt 25 days after the order was created. The log has no promised date, so late means "slower than usual here". Until June, 26% of the orders took longer than 25 days, so this marks the slowest quarter. It is also the point where the ranking study's label is decided (11 + 14 days). The same limit applies to every supplier. A limit per supplier would hide exactly what is measured, but a normal delay on a slow product counts as late here. 14 and 45 days are run as a check.

**When it is known**: exactly 25 days after creation, for late and punctual orders alike. A punctual order is known sooner, but using it sooner would make recent history look better than it is. A prediction for an order created at `t` only uses the supplier's orders created at `t` minus 25 days or before.

An order with all its lines deleted within the 25 days has no outcome. It is left out and counted.

| Period | Orders created | Used for |
|---|---|---|
| Train | 1 April to 6 July 2018 | Prior (with all outcomes known on 1 August), LightGBM |
| Validation | 1 August to 12 September 2018 | Half-lives, hazard, LightGBM settings, best simple method |
| Test | 8 October to 22 December 2018 | Once |

Each gap is at least 25 days, so every outcome of a period is known before the next one starts. Orders from January onwards serve as history. The test period includes Christmas and stays as it is.

## Simulation

A world is 60 suppliers with up to 100 orders each, all of one regime. Order `k` of every supplier falls at the same moment and its outcome is known before order `k + 1`. All methods predict every order from the ones before it. Unless stated, a supplier's rate is drawn from Beta(2, 6), mean 25%.

| Regime | What happens | Whose assumption it breaks |
|---|---|---|
| stable | The rate never changes | None |
| abrupt | After order `c`, uniform in 20 to 60, the rate rises by 0.4, or falls by 0.4 if it was above 0.5 | Averages, shrinkage |
| gradual | The log-odds move by 2 in a straight line, up or down, from order 20 to 80 | Change points: there is no jump |
| seasonal | The log-odds swing by 1.5 with a period of 40 orders, in step for all suppliers | Change points, and independence between suppliers |
| few orders | Stable, but the number of orders is Pareto (shape 1): half of the suppliers have one | None, but little data |
| rare bad suppliers | 95% of the suppliers near 10% (Beta(20, 180)), 5% near 90% (Beta(18, 2)) | Shrinkage: one Beta cannot describe two groups |
| streaks | The long-run rate is constant, but late follows late: P(late) = rate + 0.5 x (previous outcome - rate) | Change points and shrinkage: orders are not independent |
| temporary shock | From order `c`, the rate is 0.8 for 8 orders, then returns to its old value | Change points: the new rate is not a fresh draw |

Separate random worlds: 10 per regime for training, 20 for validation, 100 for test. **One setting per method for all regimes**, because nobody knows which regime a real supplier is in. All settings and LightGBM learn from the same simulator that tests them, which flatters every tuned method, LightGBM most.

## Methods

`n` known orders, `L` of them late.

1. **Global rate**: late share of all known orders of all suppliers.
2. **Plain average**: L / n. This is how the app summarises a supplier today.
3. **Last 10**: the same over the last 10 known orders.
4. **Exponential decay**: weighted average, the weight halves every H orders. H in 2, 5, 10, 20, 50, 100, 200.
5. **Shrinkage** (empirical Bayes): (a + L) / (a + b + n). `a` and `b` maximise the beta-binomial likelihood of the training suppliers.
6. **Shrinkage with decay**: the same with decayed counts. Same `a` and `b`, own H.
7. **Change-point detection** (Bayesian online, Adams and MacKay 2007): keeps a probability for each possible number of orders since the last change, with the same `a` and `b` after a change. Hazard in 1/10, 1/20, 1/50, 1/100, 1/200, 1/500.
8. **LightGBM**: inputs are `n`, the rates of methods 1, 2 and 3, the last 3, and decay with H 5 and 20. Trees 100 or 300, leaves 7 or 31.

Methods 2 to 4 say the global rate when nothing is known. In the simulation an **oracle** knows the true rate.

"Simple" means methods 1 to 4. The best simple method is chosen on validation.

## Measures

- **Brier score (primary)**. On public data, the mean over orders. In the simulation, its exact expectation given the true rate, which removes the noise of single outcomes, averaged over the bands 0-5, 6-20 and 21 or more known orders, so that long histories do not decide alone.
- Log loss (probabilities kept within 0.01 and 0.99), calibration error in 10 bins, and all of these per band.
- **90% intervals**. Counts L and n give a Beta posterior, with the fitted prior, or with Beta(0.5, 0.5) for methods 2 to 4. In the simulation: how often it contains the true rate, after 3, 10 and 50 orders. A true rate cannot be seen in public data, so there: how often the predicted range for the number of late orders among the supplier's next 10 contains the real number. Whole numbers make that range a little too wide. The global rate and LightGBM give no interval.
- **Noticing a change** (abrupt regime): orders after the change until the estimate has passed the middle between the old and new rate. Its price: how often an estimate is more than 0.2 away from the truth in the stable regime, from order 10.
- **Alarms**: change-point detection (probability that the last change was under 20 orders ago) against a simple alarm (last 10 against everything before, absolute difference). Both start at order 20. Each limit is set on validation worlds so that 10% of stable suppliers raise an alarm within 100 orders. Reported on test: false alarms in the regimes without a lasting jump and before the change in the abrupt one, and share detected and median delay within 40 orders.

95% intervals: 2,000 bootstrap draws over suppliers (public) or over worlds (simulation), on paired differences against the plain average and against the best simple method.

## Success rule

A method **deserves to replace the plain average** if all of these hold:

1. On the public test, the interval of its Brier difference to the plain average is entirely below 0.
2. On the public test with 0 to 5 known orders, it is not clearly worse than the plain average: the interval is not entirely above 0.
3. In the simulation, its mean difference over the 8 regimes is below 0, with an interval that excludes 0, and in no regime is it worse by more than 0.005.

Among those, the **recommendation** is the simplest one, in the order of the list above, that is not clearly worse on the public test than the method with the best validation score. Clearly worse means: an interval entirely above 0 and a difference of more than 0.002. If none qualifies, the plain average stays.

Also on the public test, for description only: each supplier counted equally, one order per supplier and day (40% of the orders share supplier and day with another), and the other two limits for late.

The test is evaluated once.

## Amendments

**1. Details the text left open (before the test was evaluated).** Seen by then: validation results of all methods. The code decided them before that run, and nothing was changed because of it.

- The seasonal phase is drawn once per world. The temporary shock starts at an order uniform in 20 to 60, like the abrupt change.
- The first order of a simulated world has no earlier order, so the global rate is then the late share of the training worlds.
- The best hazard on public validation is the lowest one offered, 1/500. The grid was not extended. With a hazard of 0 the method is plain shrinkage.

After the test: no change to data, methods, settings or rule.
