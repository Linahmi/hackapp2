"""Will this supplier's next order be late? Compares ways to answer. The design is in PROTOCOL.md.

    uv run drift.py <data folder>            tunes and compares on the validation data only
    uv run drift.py <data folder> --final    also evaluates the test data and writes results.json
"""

import argparse
import json
import os
import sys
from pathlib import Path

os.environ["OMP_NUM_THREADS"] = os.environ["OPENBLAS_NUM_THREADS"] = "5"  # read by the imports below

import lightgbm as lgb
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from scipy.stats import betabinom

sys.path.append(str(Path(__file__).parents[1] / "ranking"))
import data  # the same log, verified and cleaned the same way

SEED = 7
DAY = pd.Timedelta(days=1)

# ── Fixed in PROTOCOL.md ──
LIMIT = 25  # days before an order counts as late
STARTS = [pd.Timestamp(d) for d in ("2018-04-01", "2018-08-01", "2018-10-08", "2019-01-17")]  # train, validation, test, end
HALF_LIVES = [2, 5, 10, 20, 50, 100, 200]
HAZARDS = [1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500]
TREES = [dict(trees=t, leaves=l) for t in (100, 300) for l in (7, 31)]
SIMPLE = ["global rate", "plain average", "last 10", "decay"]
METHODS = [*SIMPLE, "shrinkage", "shrinkage with decay", "change points", "LightGBM"]  # from simple to complex
BANDS = {"0-5": (0, 5), "6-20": (6, 20), "21+": (21, np.inf)}
FINE_BANDS = {"0": (0, 0), "1-5": (1, 5), **BANDS}
REGIMES = ["stable", "abrupt", "gradual", "seasonal", "few orders", "rare bad suppliers", "streaks", "temporary shock"]
SUPPLIERS, ORDERS = 60, 100  # per simulated world
SHOCK = 8


# ── Estimators. `y` holds outcomes, one row per supplier, oldest first. Column k of a result has seen k outcomes. ──

def counts(y, half_life=None, last=None):
    """Late orders and all orders, weighted: the weight halves every `half_life` orders, or only the `last` ones count."""
    n, orders = y.shape
    if half_life is None:
        late = np.pad(np.cumsum(y, axis=1), ((0, 0), (1, 0))).astype(float)
        seen = np.arange(orders + 1.0)
        if last:
            start = np.maximum(np.arange(orders + 1) - last, 0)
            late, seen = late - late[:, start], seen - start
    else:
        keep = 0.5 ** (1 / half_life)
        late, seen = np.zeros((n, orders + 1)), np.zeros(orders + 1)
        for k in range(orders):
            late[:, k + 1], seen[k + 1] = keep * late[:, k] + y[:, k], keep * seen[k] + 1
    return late, np.broadcast_to(seen, late.shape)


def rate(late, seen, unknown):
    return np.where(seen > 0, late / np.where(seen > 0, seen, 1), unknown)


def shrink(late, seen, prior):
    return (prior[0] + late) / (sum(prior) + seen)


def run_lengths(y, prior, hazard):
    """Bayesian online change-point detection. Yields, after k = 0, 1, ... outcomes, the probability of each run length
    r = 0..k (orders since the last change) and the late orders in each run.

    An outcome is weighed by how well each run predicted it. Then every run either continues, with probability
    1 - hazard, or ends, with probability hazard, which adds to run length 0: the next order starts from the prior."""
    total = counts(y)[0]
    probability = np.ones((len(y), 1))
    for k in range(y.shape[1] + 1):
        late = total[:, [k]] - total[:, k::-1]
        yield probability, late
        if k < y.shape[1]:
            predicted = shrink(late, np.arange(k + 1), prior)
            joint = probability * np.where(y[:, [k]] == 1, predicted, 1 - predicted)
            probability = np.hstack([hazard * joint.sum(axis=1, keepdims=True), (1 - hazard) * joint])
            probability /= probability.sum(axis=1, keepdims=True)


def change_points(y, prior, hazard):
    return np.stack([(p * shrink(late, np.arange(k + 1), prior)).sum(axis=1)
                     for k, (p, late) in enumerate(run_lengths(y, prior, hazard))], axis=1)


def fit_prior(late, seen):
    """Beta prior under which the late counts of all suppliers together are most likely."""
    result = minimize(lambda x: -betabinom.logpmf(late, seen, *np.exp(x)).sum(), [0.0, 0.0], method="Nelder-Mead")
    return tuple(float(v) for v in np.exp(result.x))


def inputs(y, unknown):
    """What LightGBM sees. The last axis holds the inputs."""
    parts = [counts(y)[1], unknown, rate(*counts(y), np.nan)]
    parts += [rate(*counts(y, last=n), np.nan) for n in (3, 10)] + [rate(*counts(y, half_life=h), np.nan) for h in (5, 20)]
    return np.stack([np.broadcast_to(p, (len(y), y.shape[1] + 1)) for p in parts], axis=-1)


def fit_trees(x, late, trees, leaves):
    params = {"objective": "binary", "learning_rate": 0.05, "num_leaves": leaves, "min_data_in_leaf": 100, "num_threads": 5,
              "seed": SEED, "deterministic": True, "force_row_wise": True, "verbose": -1}
    return lgb.train(params, lgb.Dataset(x, late), trees)


def estimate(name, y, unknown, setting):
    """Estimates of every method but LightGBM. `setting` holds the prior and the chosen half-lives and hazard."""
    if name == "global rate":
        return np.broadcast_to(unknown, (len(y), y.shape[1] + 1))
    if name == "change points":
        return change_points(y, setting["prior"], setting[name])
    late, seen = weighted(name, y, setting)
    return shrink(late, seen, setting["prior"]) if "shrinkage" in name else rate(late, seen, unknown)


def weighted(name, y, setting):
    return counts(y, last=10) if name == "last 10" else counts(y, half_life=setting.get(name))


GRIDS = {"decay": HALF_LIVES, "shrinkage with decay": HALF_LIVES, "change points": HAZARDS}


def tune(score, prior, trees):
    """`score(name, setting)` is the validation Brier score. `trees` are the fitted LightGBM candidates."""
    setting, trials = {"prior": prior}, {}
    for name, grid in GRIDS.items():
        trials[name] = [[value, score(name, {**setting, name: value})] for value in grid]
        setting[name] = min(trials[name], key=lambda t: t[1])[0]
    trials["LightGBM"] = [[p, score("LightGBM", {"LightGBM": m})] for p, m in zip(TREES, trees)]
    best = min(range(len(TREES)), key=lambda i: trials["LightGBM"][i][1])
    setting["LightGBM"] = trees[best]
    validation = {n: score(n, setting) for n in METHODS}
    chosen = {n: v for n, v in setting.items() if n != "LightGBM"} | {"LightGBM": TREES[best]}
    report = {"chosen": chosen, "brier": validation, "best": min(METHODS, key=validation.get), "best simple": min(SIMPLE, key=validation.get), "trials": trials}
    return setting, report


# ── Intervals and scores ──

def rate_draws(rng, name, y, k, setting, draws=1000):
    """Draws from what the method believes about the rate of each supplier after `k` outcomes. Shape (suppliers, draws)."""
    y = y[:, :k]
    prior = setting["prior"] if name in ("shrinkage", "shrinkage with decay", "change points") else (0.5, 0.5)
    if name != "change points":
        late, seen = (c[:, [-1]] for c in weighted(name, y, setting))
        return rng.beta(prior[0] + late, prior[1] + seen - late, (len(y), draws))
    *_, (probability, late) = run_lengths(y, prior, setting[name])
    return run_draws(rng, probability, late, prior, draws)


def run_draws(rng, probability, late, prior, draws=1000):
    n, width = probability.shape
    row = np.arange(n)[:, None]
    limits = np.minimum(np.cumsum(probability, axis=1), 1) + row
    limits[:, -1] = row[:, 0] + 1
    run = np.searchsorted(limits.ravel(), (rng.random((n, draws)) + row).ravel(), side="right").reshape(n, draws) - row * width
    run = np.clip(run, 0, width - 1)
    s = late[row, run]
    return rng.beta(prior[0] + s, prior[1] + run - s)


def interval(value, weight, draws=2000):
    """Weighted mean and its 95% interval. One value and weight per supplier or world, which are resampled."""
    value, weight = np.asarray(value, dtype=float), np.asarray(weight, dtype=float)
    value, weight = value[weight > 0], weight[weight > 0]
    if len(value) == 0:
        return None
    n = len(value)
    chosen = np.random.default_rng(SEED).multinomial(n, np.full(n, 1 / n), size=draws) * weight
    means = chosen @ value / chosen.sum(axis=1)
    return [round(float(x), 4) for x in (value @ weight / weight.sum(), *np.percentile(means, [2.5, 97.5]))]


def brier(p, truth):
    """Expected score given the true rate. With an outcome of 0 or 1 as truth, the usual Brier score."""
    return (p - truth) ** 2 + truth * (1 - truth)


def log_loss(p, truth):
    p = np.clip(p, 0.01, 0.99)
    return -(truth * np.log(p) + (1 - truth) * np.log(1 - p))


def calibration(p, truth):
    p, truth = np.asarray(p), np.asarray(truth)
    bins = np.minimum((p * 10).astype(int), 9)
    table = [{"n": int(m.sum()), "predicted": round(float(p[m].mean()), 3), "observed": round(float(truth[m].mean()), 3)}
             for b in range(10) if (m := bins == b).any()]
    return {"error": round(sum(b["n"] * abs(b["predicted"] - b["observed"]) for b in table) / len(p), 4), "bins": table}


# ── Public data ──

def orders_from(items, events, limit):
    """One row per purchase order: supplier, creation, and whether goods were still missing `limit` days later."""
    first = lambda activity: events[events.activity == activity].groupby("item").time.min()
    lines = items[["vendor", "document"]].assign(created=first("Create Purchase Order Item"), received=first("Record Goods Receipt"),
                                                 deleted=first("Delete Purchase Order Item")).dropna(subset="created")
    lines["start"] = lines.groupby("document").created.transform("min")
    lines = lines[lines.created <= lines.start + DAY]
    known = lines.start + limit * DAY
    gone = lines.deleted <= known
    lines["missing"] = ~gone & ~(lines.received <= known)
    lines["cancelled"] = gone & ~(lines.received <= known)
    orders = lines.groupby("document").agg(vendor=("vendor", "first"), created=("start", "first"),
                                           late=("missing", "max"), cancelled=("cancelled", "min")).reset_index()
    return orders.astype({"late": int}).sort_values(["created", "document"], ignore_index=True)


def with_history(orders, limit):
    """Adds, for the moment each order was created, the number of known outcomes of its supplier and the global late rate."""
    orders = orders[~orders.cancelled].reset_index(drop=True)
    now = orders.created - limit * DAY
    seen = np.searchsorted(orders.created, now, side="right")
    late = np.concatenate([[0], np.cumsum(orders.late)])
    orders["global_rate"] = np.where(seen > 0, late[seen] / np.maximum(seen, 1), 0.5)
    orders["known"] = 0
    for rows in orders.groupby("vendor").indices.values():
        orders.loc[rows, "known"] = np.searchsorted(orders.created.to_numpy()[rows], now.to_numpy()[rows], side="right")
    return orders


def public_estimates(name, orders, wanted, setting):
    """The estimate for each order in the mask `wanted`, from the outcomes its supplier had by then."""
    out = np.full(len(orders), np.nan)
    if name == "LightGBM":
        out[wanted] = setting[name].predict(public_inputs(orders, wanted))
        return out[wanted]
    late, known, overall = (orders[c].to_numpy() for c in ("late", "known", "global_rate"))
    for rows in orders.groupby("vendor").indices.values():
        ask = rows[wanted[rows]]
        if len(ask):
            y = late[rows][None, :known[ask].max()]
            if name in ("global rate", "plain average", "last 10", "decay"):  # these fall back on the rate at that moment
                values = overall[ask] if name == "global rate" else rate(*(c[0, known[ask]] for c in weighted(name, y, setting)), overall[ask])
            else:
                values = estimate(name, y, None, setting)[0, known[ask]]
            out[ask] = values
    return out[wanted]


def public_inputs(orders, wanted):
    late, known, overall = (orders[c].to_numpy() for c in ("late", "known", "global_rate"))
    out = np.full((len(orders), 7), np.nan)
    for rows in orders.groupby("vendor").indices.values():
        ask = rows[wanted[rows]]
        if len(ask):
            out[ask] = inputs(late[rows][None, :known[ask].max()], np.nan)[0, known[ask]]
    out[:, 1] = overall
    return out[wanted]


def by_supplier(orders, values, mask=None):
    """Mean over orders, resampling suppliers."""
    frame = pd.DataFrame({"vendor": orders.vendor.to_numpy(), "v": values})
    groups = (frame if mask is None else frame[mask]).groupby("vendor").v.agg(["mean", "size"])
    return interval(groups["mean"].to_numpy(), groups["size"].to_numpy())


def compare_public(test, estimates, references, detail=True):
    late = test.late.to_numpy()
    scores = {n: brier(p, late) for n, p in estimates.items()}
    masks = {"all": np.ones(len(test), bool)} | {b: test.known.between(*limits).to_numpy() for b, limits in FINE_BANDS.items()}
    result = {}
    for name, p in estimates.items():
        result[name] = {part: {"brier": by_supplier(test, scores[name], mask),
                               **{f"minus {r}": by_supplier(test, scores[name] - scores[r], mask) for r in references},
                               "log_loss": round(float(log_loss(p, late)[mask].mean()), 4), "calibration_error": calibration(p[mask], late[mask])["error"]}
                        for part, mask in (masks if detail else {"all": masks["all"]}).items() if mask.any()}
        result[name]["calibration"] = calibration(p, late)["bins"] if detail else None
    if detail:
        day = ~test.assign(day=test.created.dt.date).duplicated(["vendor", "day"]).to_numpy()
        for name in estimates:
            gap = scores[name] - scores["plain average"]
            means = pd.Series(gap).groupby(test.vendor.to_numpy()).mean()
            result[name]["minus plain average, suppliers count equally"] = interval(means, np.ones(len(means)))
            result[name]["minus plain average, one order per supplier and day"] = by_supplier(test, gap, day)
    return result


def public_coverage(orders, wanted, setting, size=10):
    """How often the 90% range for the late orders among a supplier's next 10 contains the real number."""
    rng = np.random.default_rng(SEED)
    late, known = orders.late.to_numpy(), orders.known.to_numpy()
    names = [n for n in METHODS if n not in ("global rate", "LightGBM")]
    hits = {n: [] for n in names}
    index = []
    for rows in orders.groupby("vendor").indices.values():
        position = np.flatnonzero(wanted[rows])
        position = position[position + size <= len(rows)]
        for k in np.unique(known[rows][position]):
            at = position[known[rows][position] == k]
            actual = np.array([late[rows[i:i + size]].sum() for i in at])
            index.extend(rows[at])
            for name in names:
                low, high = np.percentile(rng.binomial(size, rate_draws(rng, name, late[rows][None], k, setting)[0]), [5, 95])
                hits[name].extend((actual >= low) & (actual <= high))
    part = orders.loc[index].reset_index(drop=True)
    masks = {"all": np.ones(len(part), bool)} | {b: part.known.between(*limits).to_numpy() for b, limits in BANDS.items()}
    return {"orders": {b: int(m.sum()) for b, m in masks.items()},
            **{n: {b: by_supplier(part, np.array(h, dtype=float), m) for b, m in masks.items()} for n, h in hits.items()}}


def public_study(raw, limit, final):
    everything = orders_from(*raw, limit)
    orders = with_history(everything, limit)
    train, validation, test = (((orders.created >= a) & (orders.created < b - limit * DAY)).to_numpy() for a, b in zip(STARTS, STARTS[1:]))
    past = orders[orders.created < STARTS[1] - limit * DAY].groupby("vendor").late.agg(["sum", "size"])
    x = public_inputs(orders, train)
    trees = [fit_trees(x, orders.late[train], **p) for p in TREES]
    truth = orders.late[validation].to_numpy()
    score = lambda name, setting: round(float(brier(public_estimates(name, orders, validation, setting), truth).mean()), 5)
    setting, report = tune(score, fit_prior(past["sum"].to_numpy(), past["size"].to_numpy()), trees)
    describe = lambda m: {"orders": int(m.sum()), "suppliers": orders.vendor[m].nunique(), "late_share": round(orders.late[m].mean(), 4),
                          "orders_by_known_history": {b: int(orders.known[m].between(*limits).sum()) for b, limits in FINE_BANDS.items()}}
    parts = {"train": train, "validation": validation} | ({"test": test} if final else {})
    result = {"limit_days": limit, "orders": len(everything), "cancelled_left_out": int(everything.cancelled.sum()),
              "periods": {n: describe(m) for n, m in parts.items()}, "validation": report}
    if final:
        estimates = {n: public_estimates(n, orders, test, setting) for n in METHODS}
        references = dict.fromkeys(["plain average", report["best simple"], report["best"]])
        result["test"] = compare_public(orders[test].reset_index(drop=True), estimates, references, detail=limit == LIMIT)
        if limit == LIMIT:
            months = orders.created[test].dt.strftime("%Y-%m").to_numpy()
            y = orders.late[test].to_numpy()
            result["test_by_month"] = {m: {"orders": int((months == m).sum()), "late_share": round(float(y[months == m].mean()), 4),
                                           **{n: round(float(brier(p, y)[months == m].mean()), 4) for n, p in estimates.items()}} for m in np.unique(months)}
            result["coverage_of_90%_range_for_next_10_orders"] = public_coverage(orders, test, setting)
    return result


# ── Simulation ──

def simulate(regime, worlds, purpose):
    """True rates and outcomes, shape (worlds x suppliers, orders), which orders exist, and where the change falls."""
    rng = np.random.default_rng([SEED, ["train", "validation", "test"].index(purpose), REGIMES.index(regime)])
    n = worlds * SUPPLIERS
    step = np.arange(ORDERS)
    logit, expit = lambda p: np.log(p / (1 - p)), lambda x: 1 / (1 + np.exp(-x))
    base = rng.beta(2, 6, (n, 1))
    change = rng.integers(20, 61, (n, 1))
    exists = np.ones((n, ORDERS), bool)
    p = np.repeat(base, ORDERS, axis=1)
    if regime == "abrupt":
        p = np.where(step >= change, base + np.where(base > 0.5, -0.4, 0.4), base)
    elif regime == "gradual":
        p = expit(logit(base) + rng.choice([-2, 2], (n, 1)) * np.clip((step - 20) / 60, 0, 1))
    elif regime == "seasonal":
        phase = np.repeat(rng.uniform(0, 2 * np.pi, worlds), SUPPLIERS)[:, None]
        p = expit(logit(base) + 1.5 * np.sin(2 * np.pi * step / 40 + phase))
    elif regime == "few orders":
        exists = step < np.floor(1 / rng.random((n, 1)))
    elif regime == "rare bad suppliers":
        p = np.repeat(np.where(rng.random((n, 1)) < 0.05, rng.beta(18, 2, (n, 1)), rng.beta(20, 180, (n, 1))), ORDERS, axis=1)
    elif regime == "temporary shock":
        p = np.where((step >= change) & (step < change + SHOCK), 0.8, base)
    chance = rng.random((n, ORDERS))
    y = (chance < p).astype(int)
    if regime == "streaks":
        p = p.copy()
        for k in range(1, ORDERS):
            p[:, k] = base[:, 0] + 0.5 * (y[:, k - 1] - base[:, 0])
            y[:, k] = chance[:, k] < p[:, k]
    return {"rate": p, "y": y, "exists": exists, "change": change[:, 0], "worlds": worlds}


def pooled(world, start):
    """Late share of all orders of the world before each step. Column 0 has none, so it takes the training share."""
    shape = (world["worlds"], SUPPLIERS, ORDERS)
    late = (world["y"] * world["exists"]).reshape(shape).sum(axis=1).cumsum(axis=1)
    seen = world["exists"].reshape(shape).sum(axis=1).cumsum(axis=1)
    share = np.hstack([np.full((len(late), 1), start), late / seen])
    return np.repeat(share, SUPPLIERS, axis=0)


def simulated_estimates(name, world, setting):
    """One estimate per order, made before its outcome."""
    unknown = pooled(world, setting["start"])
    if name == "LightGBM":
        x = inputs(world["y"], unknown)[:, :-1]
        return setting[name].predict(x.reshape(-1, x.shape[-1])).reshape(x.shape[:2])
    return estimate(name, world["y"], unknown, setting)[:, :-1]


def by_world(world, values, band):
    """Mean per world over the orders with that much history. A world without such orders gives NaN."""
    step = np.arange(ORDERS)
    use = world["exists"] & (step >= band[0]) & (step <= band[1])
    shape = (world["worlds"], -1)
    n = use.reshape(shape).sum(axis=1)
    return np.where(n > 0, (values * use).reshape(shape).sum(axis=1) / np.maximum(n, 1), np.nan)


def over_bands(world, values):
    return np.nanmean([by_world(world, values, b) for b in BANDS.values()], axis=0)


def alarm_scores(y, setting):
    """How much each alarm believes in a recent change, before each order. Column k has seen k outcomes."""
    late, seen = counts(y)
    recent, n = counts(y, last=10)
    difference = np.abs(rate(recent, n, 0) - rate(late - recent, seen - n, 0))
    short = np.stack([p[:, :20].sum(axis=1) for p, _ in run_lengths(y, setting["prior"], setting["change points"])], axis=1)
    return {name: np.where(np.arange(ORDERS + 1) >= 20, s, -np.inf) for name, s in
            {"change points": short, "last 10 against the rest": difference}.items()}


def alarms(worlds, limits, setting):
    result = {name: {} for name in limits}
    for regime, world in worlds.items():
        if regime == "few orders":
            continue
        for name, score in alarm_scores(world["y"], setting).items():
            raised = score > limits[name]
            if regime != "abrupt":
                per_world = raised.any(axis=1).reshape(world["worlds"], -1).mean(axis=1)
                result[name][f"suppliers with an alarm: {regime}"] = interval(per_world, np.ones(len(per_world)))
                continue
            k, change = np.arange(ORDERS + 1), world["change"][:, None]
            early = (raised & (k <= change)).any(axis=1)
            window = raised & (k > change) & (k <= change + 40)
            found = window.any(axis=1)[~early]
            delay = (window.argmax(axis=1) - world["change"])[~early]
            result[name]["abrupt"] = {"alarm before the change": round(float(early.mean()), 4), "detected within 40 orders": round(float(found.mean()), 4),
                                      "median delay when detected": float(np.median(delay[found]))}
    return result


def noticing(world, stable, estimates, stable_estimates):
    """Orders until the estimate has passed the middle between old and new rate, and how often it strays without a change."""
    old, new = world["rate"][:, 0], world["rate"][:, -1]
    middle, k = ((old + new) / 2)[:, None], np.arange(ORDERS)
    result = {}
    for name, p in estimates.items():
        after = (np.where((new > old)[:, None], p >= middle, p <= middle)) & (k >= world["change"][:, None])
        delay = np.where(after.any(axis=1), after.argmax(axis=1) - world["change"], np.inf)
        result[name] = {"median orders to notice": float(np.median(delay)), "noticed within 10": round(float((delay <= 10).mean()), 4),
                        "strays by more than 0.2 when stable": round(float((np.abs(stable_estimates[name] - stable["rate"]) > 0.2)[:, 10:].mean()), 4)}
    return result


def simulated_coverage(world, setting):
    rng = np.random.default_rng(SEED)
    result = {}
    for name in [n for n in METHODS if n not in ("global rate", "LightGBM")]:
        result[name] = {}
        for k in (3, 10, 50):
            use = world["exists"][:, k]
            low, high = np.percentile(rate_draws(rng, name, world["y"][use], k, setting), [5, 95], axis=1)
            truth = world["rate"][use, k]
            result[name][str(k)] = {"covers": round(float(((truth >= low) & (truth <= high)).mean()), 4), "width": round(float((high - low).mean()), 4)}
    return result


def simulation_study(final):
    train, validation = ({r: simulate(r, n, purpose) for r in REGIMES} for n, purpose in ((10, "train"), (20, "validation")))
    late = np.concatenate([(w["y"] * w["exists"]).sum(axis=1) for w in train.values()])
    seen = np.concatenate([w["exists"].sum(axis=1) for w in train.values()])
    start = float(late.sum() / seen.sum())
    x = np.concatenate([inputs(w["y"], pooled(w, start))[:, :-1][w["exists"]] for w in train.values()])
    y = np.concatenate([w["y"][w["exists"]] for w in train.values()])
    trees = [fit_trees(x, y, **p) for p in TREES]

    def score(name, setting):
        setting = {**setting, "start": start}
        return round(float(np.mean([over_bands(w, brier(simulated_estimates(name, w, setting), w["rate"])).mean() for w in validation.values()])), 5)

    setting, report = tune(score, fit_prior(late, seen), trees)
    setting["start"] = start
    limits = {n: float(np.quantile(s.max(axis=1), 0.9)) for n, s in alarm_scores(validation["stable"]["y"], setting).items()}
    result = {"validation": report, "alarm_limits": limits}
    if final:
        test = {r: simulate(r, 100, "test") for r in REGIMES}
        estimates = {r: {n: simulated_estimates(n, w, setting) for n in METHODS} | {"oracle": w["rate"]} for r, w in test.items()}
        names, references = [*METHODS, "oracle"], dict.fromkeys(["plain average", report["best simple"]])
        ones = np.ones(100)
        result["test"] = {}
        overall = {n: [] for n in names}
        for regime, world in test.items():
            score_of = {n: brier(estimates[regime][n], world["rate"]) for n in names}
            means = {n: over_bands(world, s) for n, s in score_of.items()}
            result["test"][regime] = {}
            for n in names:
                overall[n].append(means[n])
                p, truth = estimates[regime][n][world["exists"]], world["rate"][world["exists"]]
                bands = {}
                for band, edges in FINE_BANDS.items():
                    values = {m: by_world(world, score_of[m], edges) for m in (n, "plain average")}
                    ok = ~np.isnan(values[n])
                    bands[band] = {"brier": interval(np.nan_to_num(values[n]), ok), "minus plain average": interval(np.nan_to_num(values[n] - values["plain average"]), ok)}
                result["test"][regime][n] = {"brier": interval(means[n], ones), **{f"minus {r}": interval(means[n] - means[r], ones) for r in references},
                                             "log_loss": round(float(over_bands(world, log_loss(estimates[regime][n], world["rate"])).mean()), 4),
                                             "calibration_error": calibration(p, truth)["error"], "bands": bands}
        # World i of every regime has its own random numbers, so averaging them keeps 100 independent units.
        mean = {n: np.mean(v, axis=0) for n, v in overall.items()}
        result["test"]["mean of regimes"] = {n: {"brier": interval(mean[n], ones), **{f"minus {r}": interval(mean[n] - mean[r], ones) for r in references}} for n in names}
        result["noticing"] = noticing(test["abrupt"], test["stable"], estimates["abrupt"], estimates["stable"])
        result["alarms"] = alarms(test, limits, setting)
        result["coverage_of_90%_interval_for_the_rate"] = {r: simulated_coverage(w, setting) for r, w in test.items()}
    return result


def verdict(public, simulated):
    """The success rule of PROTOCOL.md."""
    test, best, checks = public["test"], public["validation"]["best"], {}
    for name in METHODS:
        if name != "plain average":
            minus = lambda part: part[name]["minus plain average"]
            checks[name] = {
                "better on public data": test[name]["all"]["minus plain average"][2] < 0,
                "not worse with 0-5 known orders": test[name]["0-5"]["minus plain average"][1] <= 0,
                "better in the simulation": minus(simulated["test"]["mean of regimes"])[2] < 0,
                "no regime worse by more than 0.005": all(minus(simulated["test"][r])[0] <= 0.005 for r in REGIMES),
            }
    deserving = [n for n in METHODS if n in checks and all(checks[n].values())]
    near = [n for n in deserving if (gap := test[n]["all"][f"minus {best}"])[1] <= 0 or gap[0] <= 0.002]
    return {"checks": checks, "deserve to replace the plain average": deserving, "best on validation": best, "recommended": near[0] if near else "plain average"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--final", action="store_true")
    args = parser.parse_args()

    raw = data.clean(*data.load(args.folder))
    public, simulated = public_study(raw, LIMIT, args.final), simulation_study(args.final)
    result = {"data_source": "public: BPI Challenge 2019, DOI 10.4121/uuid:d06aff4b-79f0-45e6-8ec8-e19730c248f1, CC BY 4.0; and a simulation",
              "public": public, "simulation": simulated}
    if args.final:
        result["verdict"] = verdict(public, simulated)
        result["public_with_other_limits"] = {str(d): public_study(raw, d, True) for d in (14, 45)}
        Path(__file__).with_name("results.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
        print(json.dumps(result["verdict"], indent=1))
    else:
        print(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
