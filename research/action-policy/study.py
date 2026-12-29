"""Runs the simulation of PROTOCOL.md.   uv run study.py [--final]   Without --final, only the tuning runs."""

import os

os.environ |= {"OMP_NUM_THREADS": "1", "OPENBLAS_NUM_THREADS": "1"}  # before numpy: the processes share the machine

import json
import sys
from concurrent.futures import ProcessPoolExecutor
from itertools import product
from pathlib import Path

import numpy as np

import policies as p
import simulate as s

PROCESSES = 5
SIZES = [30, 100, 300, 1000, 3000]
SEEDS = range(60)
TUNING_SEEDS = range(1000, 1008)
EVALUATION_LISTS = 2000
T_975 = 2.001  # t quantile for 59 degrees of freedom
NEW_WEIGHTS = (10, 70, 20)
OPE_REPEATS = 300
RESULTS = Path(__file__).with_name("results.json")

BATCH = {
    "logistic, raw clicks": p.logistic_raw,
    "logistic, acted against dismissed": p.logistic_decided,
    "LambdaMART, raw clicks": lambda *log, **k: p.lambdamart(*log, corrected=False, **k),
    "LambdaMART, corrected": lambda *log, **k: p.lambdamart(*log, corrected=True, **k),
}
TREES = [{"leaves": a, "trees": b, "min_leaf": c} for a, b, c in product((2, 4, 8), (15, 50, 150), (40, 160))]
GRID = {name: TREES if "MART" in name else [{"C": c} for c in (0.1, 1, 10, 100)] for name in BATCH}
SCALES = [0.03, 0.1, 0.3]
THOMPSON = "Thompson sampling"


def rng(*key):
    return np.random.default_rng(key)


# ── One simulated world ──

def attention_weighted(values, scores):
    return (values * p.ATTENTION_SHARE[s.order(scores)]).sum(-1)


def ndcg5(gain, scores):
    top = lambda v: (gain * p.DISCOUNT[s.order(v)] * (s.order(v) < 5)).sum(-1)
    return top(scores) / top(gain)


def measure(buyer, x, scores):
    u = buyer.utility(x)
    return {
        "regret": float((attention_weighted(u, u) - attention_weighted(u, scores)).mean()),
        "ndcg@5": float(ndcg5(2 ** (3 * buyer.percentile(x)) - 1, scores).mean()),
        "acts": float(buyer.act(x, s.order(scores)).sum(1).mean()),
    }


def make_log(buyer, seed, n, swaps=False):
    """n lists in the rules' order with the buyer's responses. In d1 and d2 the buyer changes after half of them."""
    r = rng(seed, n, 1)
    x = s.draw_lists(r, n)
    position = s.order(s.rules(x))
    if swaps:
        position, _ = s.swap_neighbours(r, position)
    parts = [buyer.respond(r, x[rows], position[rows], phase) for phase, rows in enumerate((slice(0, n // 2), slice(n // 2, n)))]
    acted, dismissed = (np.concatenate(v) for v in zip(*parts))
    return p.features(x), position, acted, dismissed


def run_thompson(buyer, seed, n, scale):
    """Returns the learned weights, and the mean regret of its lists minus that of the rules while it learned."""
    r = rng(seed, n, 2)
    x = s.draw_lists(r, n)
    F, by_rules = p.features(x), s.rules(x)
    model, extra = p.Thompson(F.shape[-1], scale), 0
    for i in range(n):
        phase, scores = int(i >= n // 2), F[i] @ model.draw(r)
        position = s.order(scores)
        u = buyer.utility(x[i], phase)
        extra += attention_weighted(u, by_rules[i]) - attention_weighted(u, scores)
        model.update(F[i], position, buyer.respond(r, x[i], position, phase)[0])
    return model.mean(), float(extra / n)


def world_setup(world, seed):
    r = rng(seed, 0)  # the same draws in every world, so that b and e differ only in the clicks
    return s.Buyer(world, r), s.draw_lists(r, EVALUATION_LISTS)


def tune_job(world, seed, n):
    buyer, x = world_setup(world, seed)
    F, log = p.features(x), make_log(buyer, seed, n)
    out = {name: [measure(buyer, x, learn(*log, **k)(F))["regret"] for k in GRID[name]] for name, learn in BATCH.items()}
    return out | {THOMPSON: [run_thompson(buyer, seed, n, scale)[1] for scale in SCALES]}


def baseline_job(world, seed):
    buyer, x = world_setup(world, seed)
    scores = {"oracle": buyer.utility(x), "random": rng(seed, 3).random(x.money.shape), "oldest first": x.age,
              "current rules": s.rules(x), "delay rate x value": s.delay_times_value(x)}
    out = {name: measure(buyer, x, v) for name, v in scores.items()}
    # Exact cost of the swaps: the mean over places, not a draw.
    share, start, u = s.swap_propensity(), s.order(scores["current rules"]), buyer.utility(x)
    places = [np.full(start.shape, k) for k in range(s.N)]
    out["rules with swaps"] = {
        "regret": float((attention_weighted(u, u) - sum(share[start, k] * p.ATTENTION_SHARE[k] * u for k in range(s.N)).sum(1)).mean()),
        "acts": float(sum(share[start, k] * buyer.act(x, places[k]) for k in range(s.N)).sum(1).mean()),
    }
    return out


def learner_job(world, seed, n, settings, swaps):
    buyer, x = world_setup(world, seed)
    F, log = p.features(x), make_log(buyer, seed, n, swaps)
    out = {name: measure(buyer, x, learn(*log, **settings[name])(F)) for name, learn in BATCH.items()}
    if not swaps:
        weights, extra = run_thompson(buyer, seed, n, settings[THOMPSON])
        out[THOMPSON] = measure(buyer, x, F @ weights) | {"while learning minus rules": extra}
    return out | {"decisions": float((log[2] | log[3]).sum())}


# ── Judging a new order from old logs ──

def new_order(x, change):
    wanted = sum(w * v for w, v in zip(NEW_WEIGHTS, (x.money, x.urgency, x.blocking)))
    if change == "full":
        return s.order(wanted)
    by_rules = s.order(s.rules(x))
    # Keep the pair, then let the new weights choose inside it.
    return s.order(-(by_rules // 2) * 1000 + wanted)


def ope_job(world, swaps, n, repeat):
    r = rng(repeat, n, 4)
    buyer, x = s.Buyer(world), s.draw_lists(r, n)
    by_rules = s.order(s.rules(x))
    logged, offset = s.swap_neighbours(r, by_rules) if swaps else (by_rules, None)
    propensity = s.swap_propensity()[by_rules, logged] if swaps else np.ones(by_rules.shape)
    acted, _ = buyer.respond(r, x, logged)
    F, out = p.features(x), {}
    for change in ("small", "full"):
        target = new_order(x, change)
        q = p.click_model(F, acted, logged, target)
        out[change] = {"IPS": p.ips(acted, logged, target, propensity), "self-normalised IPS": p.snips(acted, logged, target, propensity),
                       "doubly robust": p.doubly_robust(acted, logged, target, propensity, *q)}
    if swaps and world == "b":
        out["curve"] = p.attention_curve(acted, by_rules, logged, offset, s.SWAP)
    return out


def ope_truth(world):
    x, buyer = s.draw_lists(rng(5, 5), 200000), s.Buyer(world)
    by_rules = s.order(s.rules(x))
    share = s.swap_propensity()
    out = {"rules": float(buyer.act(x, by_rules).sum(1).mean())}
    for change in ("small", "full"):
        target = new_order(x, change)
        out[change] = {"truth": float(buyer.act(x, target).sum(1).mean()),
                       "places tried without swaps": float((target == by_rules).mean()),
                       "places tried with swaps": float((share[by_rules, target] > 0).mean())}
    return out


# ── Summaries ──

def interval(values):
    v = np.asarray(values)
    half = T_975 * v.std(ddof=1) / np.sqrt(len(v))
    return [round(float(z), 4) for z in (v.mean(), v.mean() - half, v.mean() + half)]


def verdict(difference, random_regret):
    mean, low, high = difference
    return "beats" if high < 0 and mean <= -0.05 * random_regret else "loses" if low > 0 else "no clear difference"


def lists_needed(verdicts):
    """The smallest size from which the learner beats the rules at every larger size too."""
    needed = None
    for n in reversed(SIZES):
        if verdicts[str(n)] != "beats":
            break
        needed = n
    return needed


def _call(job):
    return globals()[job[0]](*job[1:])


def tune(run):
    jobs = [("tune_job", w, seed, n) for w in "abc" for seed in TUNING_SEEDS for n in (300, 3000)]
    results = run(jobs)
    options = GRID | {THOMPSON: SCALES}
    means = {name: np.mean([r[name] for r in results], 0) for name in options}
    return {name: options[name][int(np.argmin(m))] for name, m in means.items()}, {name: np.round(m, 4).tolist() for name, m in means.items()}


def final(run, settings):
    base = dict(zip(product(s.WORLDS, SEEDS), run([("baseline_job", w, seed) for w in s.WORLDS for seed in SEEDS])))
    plain = [(w, n, seed) for w in s.WORLDS for n in SIZES for seed in SEEDS]
    learned = dict(zip(plain, run([("learner_job", w, seed, n, settings, False) for w, n, seed in plain])))
    swapped = dict(zip(product(s.WORLDS, SEEDS), run([("learner_job", w, seed, 1000, settings, True) for w in s.WORLDS for seed in SEEDS])))

    column = lambda source, w, name, key: np.array([source[w, seed][name][key] for seed in SEEDS])
    worlds = {}
    for w in s.WORLDS:
        rules, random_regret = column(base, w, "current rules", "regret"), column(base, w, "random", "regret").mean()
        summary = lambda source, name: {key: interval(column(source, w, name, key)) for key in source[w, 0][name]} | {
            "regret minus rules": interval(column(source, w, name, "regret") - rules)}
        out = {"baselines": {name: summary(base, name) for name in base[w, 0]}, "learners": {}, "trained on swapped lists, 1000": {}}
        out["cost of swaps in acts"] = interval(column(base, w, "rules with swaps", "acts") - column(base, w, "current rules", "acts"))
        for name in [*BATCH, THOMPSON]:
            sizes = {}
            for n in SIZES:
                at = {(w, seed): learned[w, n, seed] for seed in SEEDS}
                sizes[str(n)] = summary(at, name)
                sizes[str(n)]["verdict"] = verdict(sizes[str(n)]["regret minus rules"], random_regret)
            out["learners"][name] = sizes | {"lists needed": lists_needed({n: v["verdict"] for n, v in sizes.items()})}
        for name in BATCH:
            change = column(swapped, w, name, "regret") - np.array([learned[w, 1000, seed][name]["regret"] for seed in SEEDS])
            out["trained on swapped lists, 1000"][name] = summary(swapped, name) | {"regret minus trained on unswapped": interval(change)}
        out["decisions per list"] = round(float(np.mean([learned[w, 3000, seed]["decisions"] for seed in SEEDS]) / 3000), 3)
        worlds[w] = out
    return worlds


def off_policy(run):
    out, curve = {}, {}
    for w in ("b", "e"):
        truth = ope_truth(w)
        out[w] = {"acts per list, rules": round(truth["rules"], 4)} | {c: {k: round(v, 4) for k, v in truth[c].items()} for c in ("small", "full")}
        for swaps, n in product((False, True), (300, 1000, 3000)):
            results = run([("ope_job", w, swaps, n, i) for i in range(OPE_REPEATS)])
            for change in ("small", "full"):
                for name in ("IPS", "self-normalised IPS", "doubly robust"):
                    value, error = np.array([r[change][name] for r in results]).T
                    off = value - truth[change]["truth"]
                    out[w][change][f"{name}, {'swaps' if swaps else 'no swaps'}, {n}"] = {
                        "bias": round(float(off.mean()), 4), "sd": round(float(value.std(ddof=1)), 4),
                        "coverage": round(float((np.abs(off) <= 1.96 * error).mean()), 3)}
            if swaps and w == "b":
                off = np.abs(np.array([r["curve"] for r in results]) / s.ATTENTION - 1)
                curve[str(n)] = {f"position {k + 1}": round(float(np.nanmedian(off[:, k])), 3) for k in (1, 2, 4, 9)}
    return out, curve


def main():
    with ProcessPoolExecutor(PROCESSES) as pool:
        run = lambda jobs: list(pool.map(_call, jobs, chunksize=4))
        settings, tuning = tune(run)
        print(json.dumps({"settings": settings, "tuning": tuning}, indent=1))
        if "--final" not in sys.argv:
            return
        worlds = final(run, settings)
        judged, curve = off_policy(run)
    RESULTS.write_text(json.dumps({"data": "simulated", "settings": settings, "tuning regret": tuning, "worlds": worlds,
                                   "judging a new order": judged, "attention curve, median relative error": curve}, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
