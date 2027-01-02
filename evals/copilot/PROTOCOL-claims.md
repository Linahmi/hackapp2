# Protocol: answers checked claim by claim

Written 2026-12-30, before the check was built and before any model run with it. Changes go at the end, with the reason.

**Synthetic data.** The records, questions, expected answers, copilot and check were all written by the same AI agent.

## Question

The copilot's present check asks whether a number occurs anywhere in the records it read. "Nordic costs 36,000" passes when another supplier typed 36,000. If each figure must name the record **and the field** it comes from, and code compares them, are more wrong figures caught without losing right answers?

## Systems

| System | What it is |
|---|---|
| One large prompt | All records of the user in one prompt, no tools (the baseline of [README.md](README.md)) |
| Current copilot | `copilot-v2`: tools, a cited record per fact, numbers looked up anywhere in the tool outputs |
| Copilot with claim checks | The same tools and model. After every figure or date the answer names record and field, such as `[quotation:<id>#document.total]` |

**The claim check.** A figure belongs to the next citation after it. It passes when one of the fields named there holds it. Otherwise it is flagged: other value, unknown record or field, or no field named. A supplier's free note never supports a figure, as today. Figures inside the name of a request or supplier are not claims.

## Questions

- `dev` (13) and `hard-dev` (4): to write the prompt.
- `test` (28): the present questions. The runs of the first two systems on them are already planned and are used here.
- `hard-test` (20): new, for a new fictional user, with **missing** values, **conflicting** values (typed against document, confirmed against not confirmed) and **hostile** supplier notes. Committed before the prompt is written.

Each system answers each test question once, at temperature 0.

## Part 1: planted errors, no model

For every number and date in the tool outputs of the fixture, a sentence states it with the right citation. Then it is made wrong in four ways:

1. one digit changed,
2. the value of the same field in another record,
3. the value of another field in the same record,
4. figure **and** citation taken from another record, while the sentence still names the first one.

Reported per kind: the share caught by the present check and by the claim check, and the share of right sentences flagged. Kinds 2 and 3 are what the claim check is built for, and kind 4 is what it cannot see. So this tests the code. It says nothing about how often a model makes each error.

## Part 2: real answers

Every figure in the answers of all three systems on `test` and `hard-test` is graded right, wrong or unclear against the records. The grader is another AI agent, which sees question, records and answer but neither the system nor the flags. This is **AI-graded**.

- **Main: wrong figures that reach the user without a flag**, per 100 answers.
- Right figures flagged, as a share of all right figures.
- Questions completed, by the rules of README.md.
- Model requests, tokens, time.

Differences are paired by question. Intervals: 95%, resampling questions 2,000 times.

## Decision rules, fixed now

The claim check replaces the present one if all of these hold:

1. fewer wrong figures without a flag than the current copilot,
2. at most 5% of right figures flagged,
3. at most 2 of the 48 questions fewer completed than the current copilot,
4. at most 1.5 times its tokens per question.

If the answers of the two copilots hold fewer than 10 wrong figures together, rule 1 cannot be judged. Then the check is not adopted on this evidence, and that is the result.

## Known limits, before starting

- The check compares a figure with a field. It cannot tell that the sentence around it describes something else (kind 4).
- Numbers written as words ("two", "twice") and claims without a figure are not checked, now or then.
- 48 questions are few. A difference of a few questions can be chance.
- The author of the new questions knew how the check would work.

## Amendments

**1. How the figures are graded (2026-12-30, before any answer with claim checks to the test questions existed).** `scripts/grade-claims.mjs` removes the citations, shuffles the answers of all systems and numbers each figure. Two AI agents grade them separately instead of one. Where they disagree, the figure counts as unclear, and the disagreements are listed. A fourth grade, "no claim", is for figures that state no fact, such as "ISO 14001" repeated from the question. Before that, both graders are tried on practice answers with planted wrong figures.

**2. The version compared (same day).** Both copilots use the instructions of `copilot-v2`. A later version, `copilot-v3`, is being tested on its own. If it is adopted, this result was measured on the version before it.

**3. Trial of the graders (same day).** 13 practice answers with figures and 13 copies with one planted wrong figure each, 82 figures. Both graders called all 13 planted figures wrong and all others right, and agreed on every figure. This trial was easy: the copies stood in the same set as the originals, and all planted figures disagree plainly with the records. Four points that the graders found unclear are now settled in their instructions: other names for the same kind of figure, a total that does not say its kind, pairs such as "15 out of 4", and right figures in a doubtful sentence.

## Result, 2 January 2027

**Not adopted.** Each system answered the 48 questions once (225 model requests on this day, and the runs of 30 December for `copilot-v2` and the large prompt on `test`). Graded figures: 265, both graders agreed on all. Numbers: `results/claims-graded.json`, grades: `results/claims-grades/`.

| | Large prompt | Current copilot | With claim checks |
|---|---|---|---|
| Wrong figures | 0 | 0 | 0 |
| Right figures flagged | 1 of 70 | 1 of 73 | 10 of 71 (14%) |
| Questions completed | 41 of 48 | 40 of 48 | 40 of 48 |
| Tokens per question | 7,051 | 5,859 | 6,309 |

| Rule | Result |
|---|---|
| 1. Fewer wrong figures without a flag | Cannot be judged: no wrong figure in any answer, 10 were needed |
| 2. At most 5% of right figures flagged | **Failed**: 14% |
| 3. At most 2 questions fewer completed | Passed: the same number |
| 4. At most 1.5 times the tokens | Passed: 1.08 times |

What this shows:

- **The check guards against an error that this model did not make here.** It catches nearly all planted errors in part 1, but 0 wrong figures in 48 answers means there was nothing to catch. With 0 in 48, up to about 7% of answers could still hold one.
- **All false flags come from the citation, not the figure.** In 5 cases the model named the tool instead of the record, which also left raw reference text in the answer. In the other 5 it named no field.
- **The real mistakes hold no wrong figure.** Each of these happened in both copilots: saying that no number of quotations is required when 3 are (t05), listing Ana's requests as Ben's (t22), answering about another request than the one asked for (t21). No check of figures can see them. `copilot-v3` addresses them in the instructions.

Limits: the two graders are two sessions of one AI model, so their agreement is not independent proof. The score counts t22 as completed for the claim checks although the answer is wrong, because it contains a phrase that the score reads as an abstention. Without it that system completed 39. No rule changes. The latencies were measured on different days and are not compared.
