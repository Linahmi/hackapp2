"""Can we tell which values are wrong? The design is in PROTOCOL-confidence.md.

    uv run confidence.py <ad-buy-form folder> <folder with readings>            chooses on train and valid only
    uv run confidence.py <ad-buy-form folder> <folder with readings> --final    also evaluates the test part, once

The readings are {train,valid,test}-{first,second}.json, made by read.mjs.
"""
import argparse
import json
import re
import warnings
from collections import defaultdict
from pathlib import Path

import numpy as np

import rules
from data import HEADER, load
from score import CORE, EMPTY, adds_up, filled, match_rows, official, same_date, same_price

LIMIT = 0.05
DRAWS = 2000
SINGLE = ["accept all", "stated confidence", "second reading", "text check", "arithmetic", "usual accuracy"]
COMBINED = ["checks passed", "logistic regression", "LightGBM"]  # from simple to complex
PROBABILITIES = ["stated confidence", "usual accuracy", "logistic regression", "LightGBM"]
INPUTS = ["stated confidence", "second reading", "text check", "arithmetic", "usual accuracy", "agrees with rules", "rows", "document repeated"]


# ── Signals ──

def in_text(field, value, text):
    if "date" in field or "flight" in field or "amount" in field or field == "contract_num":
        return bool(re.search(rf"(?<!\d){re.escape(value.strip())}(?!\d)", text))
    plain = lambda t: re.sub(r"[\W_]", "", t.lower())
    return plain(value) in plain(text)


def same_row(a, b):
    """The same dates and amount, or missing in both."""
    return all((not a.get(f) and not b.get(f)) or bool(a.get(f) and b.get(f) and (same_price if "amount" in f else same_date)(a[f], b[f])) for f in CORE)


def judge(doc, reading, second):
    """One record per reported header value and per reported row. Only `right` looks at the labels."""
    text, other, baseline = doc["text"], second or EMPTY, rules.read(doc["text"])
    stated = reading.get("confidence", {"header": {}, "rows": []})
    unknown = second is None
    header = []
    for field, value in filled(reading["header"]).items():
        agrees = lambda r: bool(r["header"].get(field)) and official(field, value, r["header"][field])
        header.append({
            "field": field, "right": any(official(field, value, label) for label, _ in doc["header"].get(field, [])),
            "stated confidence": (stated["header"].get(field) or 0) / 100, "second reading": 0.5 if unknown else float(agrees(other)),
            "text check": float(in_text(field, value, text)), "agrees with rules": float(agrees(baseline)),
        })
    # match_rows leaves out rows without dates and amount, so the same ones are left out here.
    kept = [(row, sure) for row, sure in zip(reading["rows"], stated["rows"] or [0] * len(reading["rows"]), strict=True) if any(filled(row).get(f) for f in CORE)]
    rows = []
    for (row, sure), right in zip(kept, match_rows(doc, reading, CORE)[1], strict=True):
        rows.append({
            "field": "row", "right": right, "stated confidence": sure / 100,
            "second reading": 0.5 if unknown else float(any(same_row(row, r) for r in other["rows"])),
            "text check": float(all(in_text(f, row[f], text) for f in CORE if filled(row).get(f))),
            "agrees with rules": float(any(same_row(row, r) for r in baseline["rows"])),
        })
    sums = adds_up(reading)
    repeated = np.mean([v["second reading"] for v in header + rows]) if header + rows else 0
    for value in header + rows:
        value |= {"arithmetic": 0.5 if sums is None else float(sums), "rows": len(reading["rows"]), "document repeated": repeated, "accept all": 0.0}
        value["checks passed"] = value["second reading"] + value["text check"] + value["arithmetic"]
    return {"header": header, "rows": rows}


def collect(docs, first, second):
    """All values of a part as columns, with the number of the document each one comes from."""
    result = {}
    judged = [judge(doc, first[name], second.get(name)) if first.get(name) else {"header": [], "rows": []} for name, doc in docs.items()]
    for kind in ("header", "rows"):
        values = [(n, v) for n, d in enumerate(judged) for v in d[kind]]
        columns = {key: np.array([v[key] for _, v in values]) for key in (values[0][1] if values else [])}
        labelled = sum(len(d["header"]) if kind == "header" else sum(any(f in r for f in CORE) for r in d["rows"]) for d in docs.values())
        result[kind] = columns | {"document": np.array([n for n, _ in values], int), "documents": len(docs), "labelled": labelled}
    return result


# ── Learned signals ──

def learn(train):
    """The three signals that need labels, as functions of a part."""
    from lightgbm import LGBMClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    overall = train["right"].mean()
    share = defaultdict(lambda: overall, {f: train["right"][train["field"] == f].mean() for f in np.unique(train["field"])})
    usual = lambda part: np.array([share[f] for f in part["field"]])
    inputs = lambda part: np.column_stack([usual(part) if name == "usual accuracy" else part[name] for name in INPUTS])
    models = {
        "logistic regression": make_pipeline(StandardScaler(), LogisticRegression(alpha=1.0)),
        "LightGBM": LGBMClassifier(n_estimators=100, num_leaves=7, min_child_samples=30, learning_rate=0.05, random_state=0, n_jobs=4, deterministic=True, force_row_wise=True, verbose=-1),
    }
    for model in models.values():
        model.fit(inputs(train), train["right"])

    def scores(part):
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", message="X does not have valid feature names")
            return {"usual accuracy": usual(part), **{name: model.predict_proba(inputs(part))[:, 1] for name, model in models.items()}}

    return scores


def subset(part, mask):
    return {k: v[mask] if isinstance(v, np.ndarray) else v for k, v in part.items()}


def out_of_fold(train, folds=5):
    """Scores for train by models that never saw the document."""
    fold = np.random.default_rng(0).permutation(train["documents"])[train["document"]] % folds
    result = {name: np.zeros(len(fold)) for name in ("usual accuracy", "logistic regression", "LightGBM")}
    for k in range(folds):
        for name, score in learn(subset(train, fold != k))(subset(train, fold == k)).items():
            result[name][fold == k] = score
    return result


def with_scores(part, learned):
    return {name: learned[name] if name in learned else part[name] for name in SINGLE + COMBINED}


# ── Accepting values ──

def curve(score, right, weight=None):
    """Values accepted and wrong ones among them, for every possible threshold from strict to lenient. Equal scores go together."""
    order = np.argsort(-score, kind="stable")
    ends = np.flatnonzero(np.append(np.diff(score[order]) != 0, True))
    weight = np.ones((1, len(score))) if weight is None else weight
    accepted = np.cumsum(weight[:, order], axis=1)[:, ends]
    wrong = np.cumsum(weight[:, order] * ~right[order], axis=1)[:, ends]
    return accepted, wrong, score[order][ends]


def share_at(score, right, limit, weight=None):
    """The largest share of values that can be accepted with at most `limit` errors among them."""
    accepted, wrong, _ = curve(score, right, weight)
    return (accepted * (wrong <= limit * accepted + 1e-9)).max(axis=1) / np.maximum(accepted[:, -1], 1)


def draws(part, times=None, seed=0):
    """How often each value counts when whole documents are drawn again."""
    n = part["documents"]
    return np.random.default_rng(seed).multinomial(n, np.full(n, 1 / n), size=times or DRAWS)[:, part["document"]].astype(float)


def naive(score, right, limit):
    accepted, wrong, at = curve(score, right)
    good = np.flatnonzero(wrong[0] <= limit * accepted[0] + 1e-9)
    return at[good[-1]] if len(good) else np.inf


def risk_control(score, right, document, documents, limit):
    """Conformal risk control. The loss of a document is its share of values that are accepted and wrong, at most 1."""
    size = np.bincount(document, minlength=documents)
    _, loss, at = curve(score, right, (1 / size[document])[None])
    good = np.flatnonzero(loss[0] + 1 <= limit * (documents + 1) + 1e-9)
    return at[good[-1]] if len(good) else np.inf


def grid(score, steps=20):
    return np.quantile(score, 1 - np.linspace(0.2, 1, steps), method="lower")


def learn_then_test(score, right, weight, thresholds, limit, level=0.9):
    """Goes from strict to lenient while the upper end of the error rate stays within the limit."""
    last = np.inf
    for threshold in thresholds:
        taken = weight * (score >= threshold)
        count = taken.sum(axis=1)
        # A draw without accepted values says nothing good about the threshold.
        rate = np.where(count > 0, (taken * ~right).sum(axis=1) / np.maximum(count, 1), 1)
        if np.quantile(rate, level) > limit:
            break
        last = threshold
    return last


# ── Report ──

def interval(values):
    return [round(float(v), 4) for v in np.quantile(values, [0.025, 0.975])]


def at_threshold(part, score, threshold, weight):
    take, wrong = score >= threshold, ~part["right"]
    n, bad = (weight * take).sum(axis=1), (weight * (take & wrong)).sum(axis=1)
    return {
        "accepted": round(float(take.mean()), 4), "accepted_interval": interval(n / weight.sum(axis=1)),
        "errors_among_accepted": round(float(wrong[take].mean()), 4) if take.any() else None,
        "errors_interval": interval((bad / np.maximum(n, 1))[n > 0]) if take.any() else None,
        "wrong_and_unchecked": round(float((take & wrong).mean()), 4),
    }


def calibration(p, right):
    bins = np.minimum((p * 10).astype(int), 9)
    gaps = [m.sum() * abs(p[m].mean() - right[m].mean()) for b in range(10) if (m := bins == b).any()]
    return {"brier": round(float(((p - right) ** 2).mean()), 4), "calibration_error": round(float(sum(gaps) / len(p)), 4)}


def decide(result):
    """The decision rules of PROTOCOL-confidence.md, on test."""
    gain = result["gain_over_best_single"]
    better = [m for m in COMBINED if gain[m]["interval"][0] > 0]
    chosen = better[0] if better else result["best_single"]
    for later in better[1:]:
        if result["gain_between"][f"{later} - {chosen}"]["interval"][0] > 0:
            chosen = later
    now = result["test"]["thresholds"][chosen]["tested"]
    holds = now["errors_interval"] is not None and now["errors_interval"][0] <= result["limit"]
    return {"combination_is_worth_it": bool(better), "chosen": chosen, "promise_holds": holds, "goes_into_the_app": bool(better) and holds}


def study(parts):
    """`parts` maps train, valid and maybe test to the columns of one kind of value."""
    train, valid = parts["train"], parts["valid"]
    learned = learn(train)
    scores = {name: with_scores(part, learned(part)) for name, part in parts.items()} | {"train": with_scores(train, out_of_fold(train))}
    errors = float((~valid["right"]).mean())
    limit = LIMIT if errors > LIMIT else errors / 2
    # Equal shares, for example all zero, are told apart by the share at 10%.
    single = {m: [float(share_at(scores["valid"][m], valid["right"], l)[0]) for l in (limit, 0.1)] for m in SINGLE}
    best = max(SINGLE, key=single.get)
    weight = {name: draws(part) for name, part in parts.items() if name != "train"}
    result = {"limit": limit, "best_single": best, "thresholds": {}}
    for m in SINGLE + COMBINED:
        s = scores["valid"][m]
        result["thresholds"][m] = {
            "naive": naive(s, valid["right"], limit), "risk control": risk_control(s, valid["right"], valid["document"], valid["documents"], limit),
            "tested": learn_then_test(s, valid["right"], weight["valid"], grid(scores["train"][m]), limit),
        }
    for name in [n for n in ("valid", "test") if n in parts]:
        part, w = parts[name], weight[name]
        right = part["right"]
        shares = {m: {l: (share_at(scores[name][m], right, l)[0], share_at(scores[name][m], right, l, w)) for l in dict.fromkeys((limit, 0.02, 0.05, 0.1))} for m in SINGLE + COMBINED}
        result[name] = {
            "values": len(right), "documents": part["documents"], "labelled": part["labelled"], "right": int(right.sum()), "errors_if_all_accepted": round(float((~right).mean()), 4),
            "share_accepted_at": {m: {f"{l:.1%}": {"share": round(float(v), 4), "interval": interval(b)} for l, (v, b) in at.items()} for m, at in shares.items()},
            "thresholds": {m: {how: at_threshold(part, scores[name][m], t, w) for how, t in ways.items()} for m, ways in result["thresholds"].items()},
            "probabilities": {m: calibration(scores[name][m], right) for m in PROBABILITIES},
            "curve": {m: [[round(float(a), 4), round(float(e), 4)] for a, e in zip(acc[0] / len(right), bad[0] / acc[0])][:: max(1, len(acc[0]) // 40)] for m in SINGLE + COMBINED for acc, bad, _ in [curve(scores[name][m], right)]},
        }
        if name == "test":
            minus = lambda a, b: {"gain": round(float(shares[a][limit][0] - shares[b][limit][0]), 4), "interval": interval(shares[a][limit][1] - shares[b][limit][1])}
            result["gain_over_best_single"] = {m: minus(m, best) for m in COMBINED}
            result["gain_between"] = {f"{b} - {a}": minus(b, a) for i, a in enumerate(COMBINED) for b in COMBINED[i + 1 :]}
            result["decision"] = decide(result)
    result["thresholds"] = {m: {how: None if np.isinf(t) else round(float(t), 4) for how, t in ways.items()} for m, ways in result["thresholds"].items()}
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("root"); parser.add_argument("readings", type=Path); parser.add_argument("--final", action="store_true")
    args = parser.parse_args()
    parts, info = {}, {}
    for name in ("train", "valid", "test") if args.final else ("train", "valid"):
        docs = load(args.root, (name,))
        runs = [json.loads((args.readings / f"{name}-{which}.json").read_text("utf-8")) for which in ("first", "second")]
        first, second = ({n: d.get("first") for n, d in run["documents"].items()} for run in runs)
        if name == "train":  # without the forms used to tune the prompt, which are not in this file
            docs = {n: d for n, d in docs.items() if n in first}
        missing = [n for n in docs if n not in first or n not in second]
        if missing:
            raise SystemExit(f"{name}: {len(missing)} documents were not read yet. Finish the run first.")
        parts[name] = collect(docs, first, second)
        info[name] = {"documents": len(docs), "unread": sum(not first[n] for n in docs), "prompts": sorted({run["promptVersion"] for run in runs})}
    result = {"data_source": "public: VRDU ad-buy forms, commit 04a4df7", "parts": info}
    for kind in ("header", "rows"):
        result[kind] = study({name: part[kind] for name, part in parts.items()})
    text = json.dumps(result, indent=1)
    if args.final:
        Path(__file__).with_name("results-confidence.json").write_text(text + "\n", encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
