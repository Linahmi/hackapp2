# Protocol: when does learning from feedback beat the fixed rules?

Written on 2026-12-29, before any policy was trained or compared. Changes are listed at the end with their reason.

**All data is simulated.** Every buyer below is invented. A result can say "a learner wins if buyers behave like this", never "a learner wins".

## Question

Procora orders the next steps with fixed weights (money 35, urgency 35, blocking 30). When does an order learned from what buyers click give better lists, how much feedback does that take, and when does it give worse ones?

## The lists

Each list has 10 actions, the most the app shows (`MAX_ACTIONS`). All are shown. Lists are independent.

| Quantity | Value | Source |
|---|---|---|
| Money share | (level - 2) / 4: 0, 0.25, 0.5, 0.75 or 1 | `moneyShare`, tier limits in `lib/procurement-policy.ts` (EUR) |
| Blocking share | The constant of the action's situation | `BLOCKING` |
| Urgency share | Clipped to 0..1, the larger of the action's own urgency and that of the delivery date | `waiting`, `offerExpiry`, `deliveryUrgency` |
| Own urgency | Age / 14; expiring offer 1 - left / 8, or document age if larger where the code does so; expiring link 1 - left / 6; expired link 1; late delivery days late / 14 | `candidateFor` |
| Score | Each share times its weight, rounded, then summed; equal scores: longest wait first | `factor`, `rankActions` |
| Amount | Lognormal, median 20,000, sigma 1.6; 5% have no known amount and get tier 2 | **Assumed** |
| Situations | chase 25%, unconfirmed 15%, approval 12%, lapsing 8%, expiring 7%, collect 7%, expired 6%, conflict, late, incomplete, duplicate 5% each | **Assumed** |
| Age | Exponential, mean 6 days, plus 5 for chase, expiring and expired | **Assumed** (5 is `CHASE_AFTER_DAYS`) |
| Days left, days late | Uniform 0..7 (offer), 0..5 (link), 1 + exponential mean 8 (late) | **Assumed** |
| Delivery date | Known for half of the actions, uniform from 5 days ago to in 60 days | **Assumed** |
| Supplier delay rate | Beta(2, 5), known exactly, independent of the rest | **Assumed**, not in the ranker today |

Real lists are often shorter and share requests and suppliers, so they carry less information than these.

## The buyers

An action has a true utility `u`: a weighted sum, standardised to mean 0 and standard deviation 1 over all actions. In every simulated world the weights are drawn around the centre below (Dirichlet, concentration 200), so buyers of one type differ a little.

| World | Utility (centre of the weights) | Expected before the run |
|---|---|---|
| a. Like the rules | money 0.40, urgency 0.30, blocking 0.30 | Rules win or tie |
| b. Other weights | money 0.10, urgency 0.70, blocking 0.20 | Learning wins |
| c. Interaction | 0.60 x (3 x money x delay rate) + 0.30 urgency + 0.10 blocking | Trees win, linear methods less |
| d1. Changes to b | a for the first half of the log, then b | Learning helps late |
| d2. Changes to a | b for the first half, then a | Learning loses |
| e. Trust bias | As b, but the clicks break the position model | Correction fails in part |
| f. Easy tasks | As a, but clicks follow ease, not value | Learning does harm |

In d1 and d2 the change comes at half of each log, whatever its length, and lists are judged by the preferences after it.

**Clicks.** The buyer looks at position k with probability 1/k. If they look, they act with probability r = 0.1 + 0.8 x sigmoid(1.5 u). If they look and do not act, they dismiss with probability 0.3.

- **e:** if they look, they first act without judging, with probability 0.6 / k. Otherwise as above.
- **f:** `u` is replaced in r by the standardised ease of the action: extend link 1, reminder 0.9, ask supplier 0.8, compare 0.5, approval 0.4, review 0.3, collect 0.3, decide offer 0.2, find alternatives 0.1.

## Policies

| Policy | How |
|---|---|
| Oracle | Sorts by true utility |
| Random, oldest first | |
| **Current rules** | The bar to beat |
| Delay rate x value | Delay rate times tier (1 to 5). The ranking study used its own three tiers |
| Logistic, raw clicks | One row per shown action, acted or not. No correction |
| Logistic, acted against dismissed | Only actions with a decision. A decision proves that the buyer looked, so no position model is needed. The app already logs both |
| LambdaMART, raw clicks | LightGBM trees with a pairwise loss weighted by the change in DCG |
| LambdaMART, corrected | The same loss, each clicked action weighted by 1 / P(looked), with the **true** 1/k. In e this is wrong by design |
| Linear Thompson sampling | Online. Bayesian linear model of the click given 1/k times the features. Orders by a random draw from the posterior, updates after each list. No knowledge of the rules at the start |

Features: money, urgency and blocking share, delay rate, log amount, kind. The position is never a feature.

The first four learners train on lists **ordered by the current rules without variation**, which is what the app would log today. A second run uses lists with neighbour swaps (below) at 1,000 lists.

## Measures

**Primary: regret per list** = attention-weighted mean utility of the oracle's order minus that of the policy, with weights proportional to 1/k over the 10 positions. The unit is standard deviations of utility.

Also NDCG@5 (gain 2^(3p) - 1, p = percentile of the utility among all actions), expected acts per list, and for Thompson sampling the mean regret of the lists shown while it was learning, which includes exploration.

Training sizes: 30, 100, 300, 1,000 and 3,000 lists. 60 test worlds (seeds 0 to 59) for each buyer type. Each is judged on 2,000 fresh lists, the same for every policy. Intervals are 95% t intervals over worlds, paired against the rules.

## Success rule

At a given size, a learner **beats** the rules if the interval of (regret - regret of the rules) is below zero **and** the mean gain is at least 5% of the regret of a random order. It **loses** if the interval is above zero. Anything else is "no clear difference". The feedback needed is the smallest size from which it beats the rules at every larger size too.

Learning would be recommended for a trial only from a size at which a learner beats the rules in b and c and does not lose in a. The verdicts in d, e and f are reported as risks, whatever they are. There are many comparisons and no correction for that, so a single narrow verdict proves little.

## Tuning

On seeds 1000 to 1007 only, in worlds a, b and c, at 300 and 3,000 lists, by mean regret. One setting per learner, used everywhere.

- Logistic: C in 0.1, 1, 10.
- LambdaMART: leaves 4 or 8, trees 50 or 150, at least 10 or 40 rows per leaf, learning rate 0.05. Each variant is tuned on its own.
- Thompson sampling: scale of the posterior draw 0.1, 0.3 or 1, by regret while learning.

## Judging a new order from old logs

The value estimated here is **acts per list**, because a log holds acts and not utility. A simulation knows the truth.

- **Logging (i):** the rules' order, always the same. **Logging (ii):** neighbour swaps. A fair coin picks the pairs (1,2)(3,4).. or (2,3)(4,5).., then each pair is swapped with probability 0.2.
- **Policies judged:** "small change" keeps the rules' order but, in the pairs (1,2)(3,4).., puts first the action that the weights 10/70/20 prefer. "Full change" sorts by the weights 10/70/20. Logging (ii) can produce every position of the small change, but not of the full one.
- **Estimators:** IPS per action and position, self-normalised IPS (per position), and doubly robust with a logistic click model (features and log position, two-fold cross-fitting). None of them is told the true click model.
- Buyers b and e with the weights at the centre, 300, 1,000 and 3,000 lists, 300 repetitions. Reported: truth, bias, standard deviation, and how often the 95% interval contains the truth.
- **Cost of the swaps:** regret and acts per list of (ii) minus (i), for each buyer type.
- **Attention curve:** from the swapped lists, estimate P(looked) at each position from the ratio of weighted clicks inside the swapped pairs, and report the error by log size for buyer b.

## Known limits

- The simulator, the buyers and the learners have the same author. The features the buyer uses are all visible to the learner, which flatters learning.
- The attention curve 1/k and the act rates are assumed. Real ones are unknown.
- Utility is a number here. In practice, nobody observes it.

## Changes

All made on 2026-12-29, after the first tuning run (seeds 1000 to 1007) and before any test seed was run.

1. **Wider tuning grids.** The best settings lay at the edge of the grids: few trees and many rows per leaf for the corrected LambdaMART, C = 10 for one logistic regression, 0.1 for Thompson sampling. Stopping there would have handicapped the learners. New grids: leaves 2, 4 or 8; trees 15, 50 or 150; rows per leaf 40 or 160, but never more than a tenth of the training rows; C also 100; posterior scale 0.03, 0.1 or 0.3. The first grids gave these mean regrets: logistic raw 0.048, logistic decided 0.044, LambdaMART raw 0.057, LambdaMART corrected 0.087.
2. **Document reviews ignore an expiring offer.** The table says that urgency takes the document's age or the expiry of the offer. The simulator only uses the age for reviews and only the expiry for "decide offer", which avoids one more invented probability.
3. **Fixed and not tuned:** Thompson sampling starts from a normal prior with mean 0 and variance 1 per weight, and assumes a click noise variance of 0.2.
4. **After the second tuning run, no third one.** The scale of the Thompson draw (0.03) and the rows per leaf (160) are again at the edge. The gain from going further was small for the trees, and a scale of zero means no exploration at all.
