"""Offline ranking study: which open deliveries should a buyer chase first? The design is in PROTOCOL.md.

    uv run study.py <data folder>            trains and compares on the validation period only
    uv run study.py <data folder> --final    also evaluates the test period and writes results.json
"""

import argparse
import json
import os
import time
from pathlib import Path

os.environ["OMP_NUM_THREADS"] = os.environ["OPENBLAS_NUM_THREADS"] = "6"  # read by the imports below

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.compose import make_column_transformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, QuantileTransformer

import data

SEED = 7
DAY = pd.Timedelta(days=1)

# ── Fixed in PROTOCOL.md ──
MIN_WAIT, MAX_WAIT, WINDOW = 11, 90, 14  # days
MIN_LIST = 20
SPLITS = {
    "train": pd.date_range("2018-04-02", "2018-07-30", freq="7D"),
    "validation": pd.date_range("2018-08-20", "2018-09-24", freq="7D"),
    "test": pd.date_range("2018-10-15", "2018-12-31", freq="7D"),
}
FEATURES = {
    "value": ["value_tier"],  # not the exact value: see amendment 1 in PROTOCOL.md
    "progress": ["wait_days", "events_so_far", "days_since_event", "changes", "confirmed", "invoiced", "had_requisition", "created_by_batch"],
    "purchase order": ["document_items", "document_received"],
    "vendor history": ["vendor_delay_rate", "vendor_history", "vendor_median_wait", "vendor_open_items", "vendor_days_since_receipt"],
    "category": ["category", "document_type", "item_type", "spend_area", "sub_spend_area"],
}
CATEGORICAL = FEATURES["category"]
COLUMNS = [c for group in FEATURES.values() for c in group]
METRICS = ["ndcg@5", "ndcg@10", "precision@10", "mrr"]


# ── Snapshots ──

def first_time(events, activity):
    return events[events.activity == activity].groupby("item").time.min()


def features(items, events, t):
    """The items open at `t` and what was known about them. Nothing after `t` is read."""
    past = events[events.time <= t]
    created = first_time(past, "Create Purchase Order Item")
    all_items = items.loc[created.index, ["vendor", "document"]].assign(created=created)
    all_items["received"] = first_time(past, "Record Goods Receipt")
    all_items["deleted"] = first_time(past, "Delete Purchase Order Item")
    closed = all_items[["received", "deleted"]].min(axis=1)
    age = (t - all_items.created) / DAY
    took = ((closed - all_items.created) / DAY).fillna(np.inf)

    waiting = all_items[closed.isna() & (age >= MIN_WAIT) & (age <= MAX_WAIT)]
    out = items.loc[waiting.index].assign(snapshot=t, wait_days=age[waiting.index])

    own = past[past.item.isin(out.index)]
    by_item = own.sort_values("time", kind="stable").groupby("item")
    out["value"] = by_item.value.last()
    out["events_so_far"] = by_item.size()
    out["days_since_event"] = (t - by_item.time.last()) / DAY
    out["changes"] = own[own.activity.str.startswith("Change ")].groupby("item").size()
    out["changes"] = out.changes.fillna(0)
    for name, activity in [("confirmed", "Receive Order Confirmation"), ("invoiced", "Record Invoice Receipt"),
                           ("had_requisition", "Create Purchase Requisition Item")]:
        out[name] = out.index.isin(own.item[own.activity == activity]).astype(int)
    batch = own[(own.activity == "Create Purchase Order Item") & own.user.str.startswith("batch")]
    out["created_by_batch"] = out.index.isin(batch.item).astype(int)

    by_document = all_items.groupby("document")
    out["document_items"] = out.document.map(by_document.size())
    out["document_received"] = out.document.map(by_document.received.count() / by_document.size())

    # Same question as the target, asked about earlier items whose answer is already known at `t`.
    known = all_items[(age >= MIN_WAIT + WINDOW) & (took > MIN_WAIT)]
    late = took[known.index] > MIN_WAIT + WINDOW
    overall = late.mean() if len(late) else 0.5
    history = late.groupby(known.vendor).agg(["sum", "size"])
    out["vendor_history"] = out.vendor.map(history["size"]).fillna(0)
    prior = 10  # an unknown vendor starts at the overall rate, which weighs as much as 10 items
    out["vendor_delay_rate"] = (out.vendor.map(history["sum"]).fillna(0) + prior * overall) / (out.vendor_history + prior)
    received = all_items.dropna(subset="received")
    out["vendor_median_wait"] = out.vendor.map(((received.received - received.created) / DAY).groupby(received.vendor).median())
    out["vendor_open_items"] = out.vendor.map(all_items[closed.isna()].groupby("vendor").size())
    out["vendor_days_since_receipt"] = (t - out.vendor.map(received.groupby("vendor").received.max())) / DAY
    return out


def labels(items_open, events, t):
    """1 if the goods are still missing `WINDOW` days after `t`. Deleted items need no chasing, so they get 0."""
    window = events[(events.time > t) & (events.time <= t + WINDOW * DAY)]
    closed = window.item[window.activity.isin(["Record Goods Receipt", "Delete Purchase Order Item"])]
    return (~items_open.index.isin(closed)).astype(int)


def build(items, events, dates, tiers=None):
    """One row per open item and snapshot. `tiers` are the value limits learned from training."""
    frames = []
    # Hindsight, only used to describe the results: never a feature.
    repriced = events[events.activity.isin(["Change Price", "Change Quantity"])].groupby("item").time.max()
    for t in dates:
        frame = features(items, events, t)
        frames.append(frame.assign(late=labels(frame, events, t), repriced_later=frame.index.map(repriced) > t))
    rows = pd.concat(frames).reset_index()
    if tiers is None:
        tiers = rows.value.quantile([1 / 3, 2 / 3]).to_numpy()
    rows["value_tier"] = np.searchsorted(tiers, rows.value) + 1
    rows["grade"] = rows.late * rows.value_tier
    rows = rows.sort_values(["snapshot", "spend_area", "item"], ignore_index=True)
    rows["group"] = rows.groupby(["snapshot", "spend_area"]).ngroup()
    # Equal scores are ordered by this number, the same for every method.
    rows["tie"] = np.random.default_rng(SEED).random(len(rows))
    return rows, tiers


# ── Rules ──

def gain(grade):
    return 2.0 ** grade - 1


def heuristic(rows):
    """The production weights (money 35, urgency 35, blocking 30) on what this log offers."""
    blocking = np.where(rows.invoiced == 1, 1.0, 0.3)  # an invoice that waits for the goods blocks a payment
    return 35 * (rows.value_tier - 1) / 2 + 35 * rows.wait_days / MAX_WAIT + 30 * blocking


RULES = {
    "oldest first": lambda r: r.wait_days,
    "highest value first": lambda r: r.value,
    "production-style heuristic": heuristic,
    "vendor delay rate": lambda r: r.vendor_delay_rate,
    "vendor delay rate x value": lambda r: r.vendor_delay_rate * gain(r.value_tier),
}


# ── Models: each fit returns (score function, probability function or None, booster or None) ──

def fit_logistic(rows, columns, alpha=10.0):
    categorical = [c for c in columns if c in CATEGORICAL]
    numeric = [c for c in columns if c not in CATEGORICAL]
    pipeline = make_pipeline(
        make_column_transformer((OneHotEncoder(handle_unknown="ignore", min_frequency=50), categorical),
                                (QuantileTransformer(output_distribution="normal", random_state=SEED), numeric)),
        LogisticRegression(alpha=alpha, max_iter=2000),
    )
    fill = rows[numeric].median()
    prepare = lambda r: r[columns].fillna(fill)
    pipeline.fit(prepare(rows), rows.late)
    probability = lambda r: pipeline.predict_proba(prepare(r))[:, 1]
    return (lambda r: probability(r) * gain(r.value_tier)), probability, None


def fit_lightgbm(rows, columns, ranker, trees=300, leaves=15, min_leaf=500, target="grade"):
    levels = {c: sorted(rows[c].unique()) for c in columns if c in CATEGORICAL}  # an unseen level becomes missing
    prepare = lambda r: r[columns].assign(**{c: pd.Categorical(r[c].where(r[c].isin(v)), categories=v) for c, v in levels.items()})
    params = {
        "learning_rate": 0.05, "num_leaves": leaves, "min_data_in_leaf": min(min_leaf, max(5, len(rows) // 20)),
        "seed": SEED, "deterministic": True, "force_row_wise": True, "verbose": -1,
        **({"objective": "lambdarank", "lambdarank_truncation_level": 30} if ranker else {"objective": "binary"}),
    }
    train = lgb.Dataset(prepare(rows), rows[target] if ranker else rows.late,
                        group=rows.groupby("group").size().to_numpy() if ranker else None)
    booster = lgb.train(params, train, trees)
    booster.prepare = prepare
    predict = lambda r: booster.predict(prepare(r))
    if ranker:
        return predict, None, booster
    return (lambda r: predict(r) * gain(r.value_tier)), predict, booster


TREE_GRID = [dict(trees=t, leaves=l, min_leaf=m) for t in (100, 300) for l in (15, 63) for m in (100, 500)]
MODELS = {
    "logistic regression": (fit_logistic, [dict(alpha=a) for a in (100.0, 10.0, 1.0)]),
    "LightGBM classifier": (lambda r, c, **p: fit_lightgbm(r, c, False, **p), TREE_GRID),
    "LightGBM LambdaMART": (lambda r, c, **p: fit_lightgbm(r, c, True, **p), TREE_GRID),
}


# ── Metrics ──

def evaluate(rows, score, by=("snapshot", "spend_area"), min_list=MIN_LIST):
    """One line per list that has enough items and at least one late item."""
    ordered = rows.assign(score=np.asarray(score)).sort_values(["score", "tie"], ascending=[False, True])
    result = []
    for key, grades in ordered.groupby(list(by)).grade:
        grade = grades.to_numpy()
        if len(grade) < min_list or grade.max() == 0:
            continue
        gains, ideal, discount = gain(grade), np.sort(gain(grade))[::-1], 1 / np.log2(np.arange(2, len(grade) + 2))
        hits = np.flatnonzero(grade == 3)  # late and in the highest value tier
        result.append((*key, *((gains[:k] @ discount[:k]) / (ideal[:k] @ discount[:k]) for k in (5, 10)),
                       (grade[:10] == 3).mean(), 1 / (hits[0] + 1) if len(hits) else 0.0))
    return pd.DataFrame(result, columns=[*by, *METRICS]).set_index(list(by))


def random_order(rows, draws=20, **options):
    rng = np.random.default_rng(SEED)
    return sum(evaluate(rows, rng.random(len(rows)), **options) for _ in range(draws)) / draws


def interval(lists, draws=2000):
    """Mean and 95% interval. Weeks and spend areas are both resampled, because lists that share either are related."""
    rng = np.random.default_rng(SEED)
    weight = np.ones((draws, len(lists)))
    for level in range(lists.index.nlevels):
        codes = pd.factorize(lists.index.get_level_values(level))[0]
        n = codes.max() + 1
        weight *= rng.multinomial(n, np.full(n, 1 / n), size=draws)[:, codes]
    weight = weight[weight.sum(axis=1) > 0]
    means = weight @ lists.to_numpy() / weight.sum(axis=1, keepdims=True)
    low, high = np.percentile(means, [2.5, 97.5], axis=0)
    return {m: [round(float(x), 4) for x in (lists[m].mean(), low[i], high[i])] for i, m in enumerate(lists)}


def calibration(late, p):
    bins = pd.Series(p).groupby(np.minimum((np.asarray(p) * 10).astype(int), 9))
    table = [{"n": len(b), "predicted": round(b.mean(), 3), "observed": round(late.to_numpy()[b.index].mean(), 3)} for _, b in bins]
    return {
        "brier": round(float(np.mean((p - late) ** 2)), 4), "auc": round(roc_auc_score(late, p), 4),
        "calibration_error": round(sum(b["n"] * abs(b["predicted"] - b["observed"]) for b in table) / len(late), 4),
        "bins": table,
    }


# ── Study ──

def tune(train, validation):
    chosen, trials = {}, {}
    for name, (fit, grid) in MODELS.items():
        scored = [(evaluate(validation, fit(train, COLUMNS, **p)[0](validation))["ndcg@10"].mean(), p) for p in grid]
        trials[name] = [{**p, "ndcg@10": round(s, 4)} for s, p in scored]
        chosen[name] = max(scored, key=lambda s: s[0])
        print(name, chosen[name], flush=True)
    return chosen, trials


def shuffled(train, seed):
    """Training rows whose outcomes are mixed inside each list, so nothing is left to learn."""
    order = train.assign(r=np.random.default_rng(seed).random(len(train))).sort_values(["group", "r"]).index
    return train.assign(grade=train.grade.to_numpy()[order], late=train.late.to_numpy()[order])


def shuffled_auc(train, rows, ranker, seeds=5, **params):
    """AUC for `late` inside the lists, after training on shuffled outcomes: 0.5 is chance.

    Inside the lists, because shuffling keeps the late share of each list, which a model may still learn.

    AUC and not NDCG: any fixed order, such as by value, has an NDCG far from the random mean, in either direction."""
    fits = (fit_lightgbm(shuffled(train, s), COLUMNS, ranker, **params) for s in range(seeds))
    scores = [rows.assign(score=booster.predict(booster.prepare(rows))) for *_, booster in fits]
    return float(np.mean([roc_auc_score(g.late, g.score) for s in scores for _, g in s.groupby("group") if g.late.nunique() == 2]))


def compare(rows, scores, references):
    lists = {"random order": random_order(rows), **{n: evaluate(rows, s) for n, s in scores.items()}}
    return {name: {**interval(m), **{f"minus {r}": interval(m - lists[r]) for r in references}} for name, m in lists.items()}


def period(rows):
    lists = evaluate(rows, rows.tie)
    return {"rows": len(rows), "items": rows["item"].nunique(), "vendors": rows.vendor.nunique(), "weeks": rows.snapshot.nunique(),
            "lists": rows.group.nunique(), "lists_evaluated": len(lists), "late_share": round(rows.late.mean(), 4),
            "grade_shares": rows.grade.value_counts(normalize=True).sort_index().round(4).to_dict()}


def breakdown(rows, scores, train):
    """For part of the items: one list per week, and the lists of the main comparison."""
    model, rule = scores
    seen = set(train.vendor)
    parts = {"vendors in training": rows.vendor.isin(seen), "vendors not in training": ~rows.vendor.isin(seen),
             "vendors without any history": rows.vendor_history == 0,
             "value certain at the snapshot": ~rows.repriced_later.astype(bool),
             "items not in training": ~rows["item"].isin(train["item"])}
    parts |= {f"category: {c}": rows.category == c for c in sorted(rows.category.unique())}
    result = {}
    for part, mask in parts.items():
        lists = {n: evaluate(rows[mask], s[mask], by=("snapshot",))[["ndcg@10"]] for n, s in scores.items()}
        lists["random order"] = random_order(rows[mask], by=("snapshot",))[["ndcg@10"]]
        n = len(next(iter(lists.values())))
        result[part] = {"rows": int(mask.sum()), "vendors": rows.vendor[mask].nunique(), "weeks": n,
                        **({name: interval(m)["ndcg@10"] for name, m in lists.items()} if n else {})}
        main = {n: evaluate(rows[mask], s[mask])[["ndcg@10"]] for n, s in scores.items()}
        if len(main[rule]):
            result[part]["main lists"] = {"lists": len(main[rule]), **{n: interval(m)["ndcg@10"] for n, m in main.items()},
                                          "difference": interval(main[model] - main[rule])["ndcg@10"]}
    return result


def final(train, test, chosen, best_model, best_rule):
    """Everything that reads the test period. Nothing is chosen from it."""
    scores = {n: np.asarray(f(test)) for n, f in RULES.items()}
    out, probabilities, timing = {}, {"constant training rate": np.full(len(test), train.late.mean()),
                                      "vendor delay rate": test.vendor_delay_rate.to_numpy()}, {}
    for name, (_, params) in chosen.items():
        begin = time.perf_counter()
        score, probability, booster = MODELS[name][0](train, COLUMNS, **params)
        fitted = time.perf_counter()
        scores[name] = np.asarray(score(test))
        timing[name] = {"train_seconds": round(fitted - begin, 2),
                        "ms_per_1000_items": round((time.perf_counter() - fitted) * 1e6 / len(test), 2)}
        if probability:
            probabilities[name] = probability(test)
        if booster:
            x = booster.prepare(test)
            parts, raw = booster.predict(x, pred_contrib=True), booster.predict(x, raw_score=True)
            gap = float(np.abs(parts.sum(axis=1) - raw).max())
            assert gap < 1e-6, f"contributions of {name} do not add up: {gap}"
            top = int(np.argmax(scores[name]))
            order = np.argsort(-np.abs(parts[top, :-1]))[:6]
            out.setdefault("explanations", {})[name] = {
                "largest_gap_between_contributions_and_score": gap, "score": round(raw[top], 3), "base": round(parts[top, -1], 3),
                "first_item": {COLUMNS[i]: {"value": str(test[COLUMNS[i]].iloc[top]), "points": round(parts[top, i], 3)} for i in order},
                "mean_absolute_contribution": dict(sorted(((c, round(float(v), 3)) for c, v in zip(COLUMNS, np.abs(parts[:, :-1]).mean(axis=0))), key=lambda x: -x[1])[:10]),
            }
    out["comparison"] = compare(test, scores, dict.fromkeys([best_rule, "production-style heuristic"]))
    out["calibration"] = {n: calibration(test.late, p) for n, p in probabilities.items()}
    out["timing"] = timing
    months = pd.concat({n: evaluate(test, scores[n])["ndcg@10"] for n in (best_model, best_rule)}, axis=1)
    out["by_month"] = {str(m): {"lists": len(g), **g.mean().round(4).to_dict()}
                       for m, g in months.groupby(months.index.get_level_values(0).to_period("M"))}
    out["breakdown"] = breakdown(test, {n: scores[n] for n in (best_model, best_rule)}, train)
    out["distinct_purchase_orders_in_top_10"] = {}
    for n in (best_model, best_rule):
        top = test.assign(s=scores[n]).sort_values(["s", "tie"], ascending=[False, True]).groupby("group").head(10)
        out["distinct_purchase_orders_in_top_10"][n] = round(top.groupby("group").document.nunique()[top.groupby("group").size() == 10].mean(), 2)

    fit, params = MODELS[best_model][0], chosen[best_model][1]
    rule = evaluate(test, scores[best_rule])[["ndcg@10"]]

    def trial(rows, columns=COLUMNS):
        lists = evaluate(test, fit(rows, columns, **params)[0](test))[["ndcg@10"]]
        return {"ndcg@10": interval(lists)["ndcg@10"], "minus best rule": interval(lists - rule)["ndcg@10"]}

    out["ablation"] = {f"without {g}": trial(train, [c for c in COLUMNS if c not in cs]) for g, cs in FEATURES.items()}
    out["learning_curve_weeks"] = {
        str(w): {"rows": len(part), **trial(part)}
        for w in (1, 2, 4, 8, len(SPLITS["train"])) for part in [train[train.snapshot >= SPLITS["train"][-w]]]}
    documents = train.document.unique()
    out["learning_curve_purchase_orders"] = {}
    for n in (30, 100, 300, 1000, 3000, len(documents)):
        runs = [trial(train[train.document.isin(np.random.default_rng(s).choice(documents, n, replace=False))])
                for s in range(5 if n < len(documents) else 1)]
        out["learning_curve_purchase_orders"][str(n)] = [r["ndcg@10"][0] for r in runs]

    out["auc_inside_lists_after_training_on_shuffled_outcomes"] = {
        n: round(shuffled_auc(train, test, "Lambda" in n, **chosen[n][1]), 4) for n in chosen if "LightGBM" in n}
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--final", action="store_true")
    args = parser.parse_args()

    raw = data.load(args.folder)
    items, events = data.clean(*raw)
    train, tiers = build(items, events, SPLITS["train"])
    validation, _ = build(items, events, SPLITS["validation"], tiers)
    chosen, trials = tune(train, validation)
    best_model = max(chosen, key=lambda n: chosen[n][0])
    rules = {n: evaluate(validation, f(validation))["ndcg@10"].mean() for n, f in RULES.items()}
    best_rule = max(rules, key=rules.get)
    result = {
        "data_source": "public: BPI Challenge 2019, DOI 10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1, CC BY 4.0",
        "audit": data.audit(*raw), "value_tier_limits": tiers.tolist(),
        "periods": {"train": period(train), "validation": period(validation)},
        "validation": {"rules": {n: round(v, 4) for n, v in rules.items()}, "trials": trials, "best_model": best_model, "best_rule": best_rule},
    }
    print(json.dumps({k: result[k] for k in ("periods", "value_tier_limits")} | {"rules": rules, "random": random_order(validation).mean().to_dict()}, indent=1))
    if args.final:
        test, _ = build(items, events, SPLITS["test"], tiers)
        result["periods"]["test"] = period(test)
        result["test"] = final(train, test, chosen, best_model, best_rule)
        Path(__file__).with_name("results.json").write_text(json.dumps(result, indent=1, default=float) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
