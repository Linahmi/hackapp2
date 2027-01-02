# Phase 4: decisions under uncertain evidence

Written 2026-12-29. Procora is an engineering project. Customer pilots, adoption and commercial validation are out of scope. No result here may be presented as real-world performance.

## The question

Procora reads evidence that can be wrong, incomplete or out of date, and then tells someone what to do first. **Does it make better decisions when every step knows how sure it is?**

```
document → value + confidence → supplier belief that can change → ranked actions, each with its reasons and doubt → decision → feedback
```

Today each arrow passes a plain value. Doubt is lost after the first step.

## Limits found in the code

| Part | Limit | Where |
|---|---|---|
| Document reading | A value is kept or dropped. Nothing says how likely it is to be right | `groundExtraction` in `lib/quotation-extraction.ts` |
| Evaluation | The same AI wrote most cases, labels and code | `docs/BENCHMARKS.md` |
| Supplier history | Plain counts and medians. Two answers and two hundred look alike apart from a sample-size note, and old records count as much as new ones | `lib/supplier-knowledge.ts` |
| Action ranking | Fixed weights 35/35/30. On our scenarios, removing money changes the scores very little (NDCG@5 0.943 against 0.938, first action right 74% against 78%), so the weights are not justified by data | `lib/action-ranking.ts`, `evals/actions/README.md` |
| Feedback | Position is logged, but the order never varies, so the effect of a position cannot be separated from the quality of the action | `lib/feedback-report.ts` |
| Copilot | The check proves that a number exists in the records, not that it describes the right thing | `lib/copilot/verify.ts` |
| Hidden instructions | In the copilot, defended by the prompt and by having no tool that writes. Not measured on the test questions yet | `lib/copilot/agent.ts` |
| Tracing | AI calls have no shared run id, and the app does not store their tokens or time, so an action cannot be followed back through the calls that produced it | all AI calls |
| Structure | The search chat (Mastra) and the copilot are two separate agents with different rules | `mastra/`, `lib/copilot/` |

## Experiments, in order

Each one gets a protocol, committed before its first test run: data, split, baselines, main measure, success rule. A negative result is kept and reported.

### 1. Unfamiliar documents

**Data:** [VRDU ad-buy forms](https://github.com/google-research-datasets/vrdu): 641 public US broadcaster order forms, labelled by people, with repeated line items and official splits whose test layouts are never seen in training. This would be the first document test here with labels nobody on this project wrote.

**Compare:** text rules, the current reader with a schema for these fields, and the same reader with the line check. Then damage the same files (blur, rotation, missing page, conflicting total) and measure the drop.

**Measure:** the dataset's own field scores, on unseen layouts.

**Limits:** advertising orders are not quotations. They have no unit price, currency or payment terms. The forms are public, so the model may have seen them. The repository states no licence, so files stay out of ours.

### 2. Knowing when a value is wrong

**Compare as confidence signals:** always accept, the model's own stated confidence, agreement between two readings, arithmetic and quote checks, logistic regression and LightGBM on all signals. Then set the threshold with conformal risk control, which limits the share of all values that are wrong and unchecked, and with tested thresholds, which limit the error rate of accepted values ([protocol](../research/documents/PROTOCOL-confidence.md)).

**Measure:** error rate against the share of values accepted without a person, calibration error, and whether the chosen limit still holds on unseen layouts, where the method's assumption is broken.

**Success rule:** at 5% error among accepted values, accept clearly more than the best single signal, with an interval that excludes zero.

**In the app:** values above the limit pass, the others ask the buyer to check that one field.

### 3. Suppliers that change

**Data:** BPI Challenge 2019 (already used, no promised date) and, if its terms allow, the USAID SCMS delivery history, which records scheduled and actual delivery dates per vendor. Plus a simulation with known change points, because real data never says when a supplier changed.

**Compare:** plain average, last 10 orders, exponential decay, empirical Bayes shrinkage, Bayesian change-point detection, LightGBM.

**Measure:** Brier score and calibration on the next order, split by how much history exists. In the simulation also the delay before a change is noticed, and false alarms.

**In the app:** the simplest method that is not clearly worse replaces the plain counts, and shows a range.

### 4. Learning which action comes first

**Data:** simulation only. No public log matches these actions.

**Compare:** oldest first, the current rules, the rule from the ranking study, logistic regression, LambdaMART trained with and without correction for position, and Thompson sampling.

**Measure:** regret, NDCG@5, and how far off-policy estimates (inverse propensity, doubly robust) are from the true value, which only a simulation can reveal.

**Guard against a rigged result:** several simulated buyers, including ones that break the learner's assumptions, fixed before any training. The question is *when* learning beats the rules and how much feedback that takes, not whether it can.

**In the app:** log the probability of each shown position. The rules stay in charge.

### 5. Answers checked claim by claim

**Done, not adopted.** No wrong figure occurred, and the check flagged 14% of the right ones: [result](../evals/copilot/PROTOCOL-claims.md#result-2-january-2027).

Each figure in a copilot answer must name the record **and the field** it comes from, and code compares them.

**Compare:** one large prompt, the current copilot, and the copilot with claim checks, on the existing 28 test questions plus new ones with missing, conflicting and hostile records. **Measure:** wrong claims caught, right claims blocked, tasks completed, cost.

### 6. The whole chain

**Simulated part done.** It helps there, but almost only through shrinkage of supplier rates: [evals/chain](../evals/chain/README.md). Open: the same with measured readings.

Same simulated cases through the full system, with uncertainty passed along and with it removed. **Measure:** cost of wrong decisions and the number of checks asked of the buyer. This answers the question at the top. If passing uncertainty along does not help, that is the finding.

## Built first: one trace

One record per AI run: run id, input hash, prompt and model version, tokens, cost, time, retries and check results. Actions and answers point to it, so "why is this first?" leads back to the page and quote. Recorded model answers replay in CI for free, so a code change that breaks a result fails the build. A worse prompt still needs a new paid run. Experiments 2, 5 and 6 need this.

## Left out on purpose

| Idea | Why not |
|---|---|
| Several agents talking to each other | One agent with typed tools is not shown to be the bottleneck |
| A vector database | The records are structured and few. Lookups are exact |
| Fine-tuning a document model | Worth it only if experiment 1 shows errors that prompts and checks cannot fix |
| Deep learning for ranking or delays | Tens of thousands of table rows: gradient boosting is the bar to beat, and it barely beat a rule |
| A score on the AgentDojo benchmark | It is written in Python for its own agents. Porting ours would test the port. Its attack ideas can be reused |

## Rules

Those of [phase 3](phase-3-plan.md) stay: label data as synthetic, public or real, give a baseline, sample size and failures, tune on `dev`, run `test` once. New: intervals resample whole documents, layouts or suppliers, not single rows, and results that depend on simulation say so in the same sentence.
