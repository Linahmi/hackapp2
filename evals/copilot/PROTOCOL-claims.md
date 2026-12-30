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
