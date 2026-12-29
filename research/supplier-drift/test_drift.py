"""Runs in seconds on small fictional data. No dataset needed."""

import numpy as np
import pandas as pd
import pytest

import data
import drift

Y = np.array([[1, 0, 0, 1]])
PRIOR = (1.0, 3.0)


@pytest.fixture(scope="module")
def log():
    """20 fictional suppliers, half of them slow, with two lines per order."""
    rng = np.random.default_rng(1)
    items, events = [], []
    for n in range(1500):
        vendor = int(rng.integers(20))
        created = pd.Timestamp("2018-01-01") + pd.Timedelta(days=rng.uniform(0, 300))
        for line in range(2):
            name = f"d{n}_{line}"
            items.append({"item": name, "vendor": f"v{vendor}", "spend_area": "s", "document": f"d{n}", "needs_receipt": "true"})
            events += [{"item": name, "activity": a, "user": "u", "value": 1.0, "time": t} for a, t in [
                ("Create Purchase Order Item", created),
                ("Record Goods Receipt", created + pd.Timedelta(days=rng.exponential(40 if vendor < 10 else 10)))]]
    return data.clean(pd.DataFrame(items), pd.DataFrame(events))


# ── Each estimator against a value worked out by hand ──

def test_averages():
    late, seen = drift.counts(Y)
    assert drift.rate(late, seen, 0.3)[0].tolist() == pytest.approx([0.3, 1, 1 / 2, 1 / 3, 2 / 4])
    assert drift.rate(*drift.counts(Y, last=2), 0.3)[0].tolist() == pytest.approx([0.3, 1, 1 / 2, 0, 1 / 2])
    # Half-life 1: weights 1/8, 1/4, 1/2, 1. Late: 1/8 + 1 of 15/8.
    assert drift.rate(*drift.counts(Y, half_life=1), 0.3)[0, 4] == pytest.approx(1.125 / 1.875)


def test_shrinkage():
    setting = {"prior": PRIOR, "shrinkage with decay": 1}
    assert drift.estimate("shrinkage", Y, 0.3, setting)[0, [0, 4]].tolist() == pytest.approx([1 / 4, 3 / 8])
    assert drift.estimate("shrinkage with decay", Y, 0.3, setting)[0, 4] == pytest.approx(2.125 / 5.875)


def test_change_points():
    # After one late order, either run is predicted at 1/4, so P(change) = hazard. Prediction: 0.2 x 1/4 + 0.8 x 2/5.
    got = drift.change_points(Y, PRIOR, 0.2)[0]
    assert got[:2].tolist() == pytest.approx([1 / 4, 0.37])
    # Then a punctual one: weights 0.2 x 3/4 and 0.8 x 3/5, so runs 0, 1, 2 get 0.2, 0.8 x 0.15/0.63, 0.8 x 0.48/0.63.
    assert got[2] == pytest.approx(0.2 / 4 + 0.8 * 0.15 / 0.63 * 1 / 5 + 0.8 * 0.48 / 0.63 * 2 / 6)
    assert drift.change_points(Y, PRIOR, 0.0)[0] == pytest.approx(drift.estimate("shrinkage", Y, 0.3, {"prior": PRIOR})[0])


def test_run_length_probabilities_sum_to_one():
    y = drift.simulate("abrupt", 1, "train")["y"]
    for k, (probability, late) in enumerate(drift.run_lengths(y, PRIOR, 0.02)):
        assert probability.shape == late.shape == (60, k + 1)
        assert probability.sum(axis=1) == pytest.approx(1)
        assert (probability >= 0).all() and (late >= 0).all() and (late <= np.arange(k + 1)).all()


def test_prior_is_recovered():
    rng = np.random.default_rng(3)
    late = rng.binomial(30, rng.beta(2, 6, 5000))
    assert drift.fit_prior(late, np.full(5000, 30)) == pytest.approx((2, 6), rel=0.1)


def test_draws_agree_with_the_estimates():
    y = drift.simulate("abrupt", 1, "train")["y"]
    setting = {"prior": PRIOR, "change points": 0.05, "shrinkage with decay": 10}
    for name in ("shrinkage", "shrinkage with decay", "change points"):
        draws = drift.rate_draws(np.random.default_rng(1), name, y, 40, setting, 20_000)
        assert draws.mean(axis=1) == pytest.approx(drift.estimate(name, y, None, setting)[:, 40], abs=0.01)


# ── No hindsight ──

def test_later_outcomes_do_not_change_earlier_estimates():
    y = drift.simulate("abrupt", 1, "train")["y"]
    other = y.copy()
    other[:, 50:] = 1 - other[:, 50:]
    setting = {"prior": PRIOR, "decay": 5, "shrinkage with decay": 5, "change points": 0.05}
    for name in drift.METHODS[1:-1]:
        assert (drift.estimate(name, y, 0.3, setting)[:, :51] == drift.estimate(name, other, 0.3, setting)[:, :51]).all()
    np.testing.assert_array_equal(drift.inputs(y, 0.3)[:, :51], drift.inputs(other, 0.3)[:, :51])


def test_public_estimates_ignore_what_was_not_known_yet(log):
    items, events = log
    t = pd.Timestamp("2018-07-01")
    moved = events.copy()  # every receipt after t comes a year later
    moved.loc[(moved.time > t) & (moved.activity == "Record Goods Receipt"), "time"] += 365 * drift.DAY
    removed = events[(events.time <= t) | (events.activity == "Create Purchase Order Item")]
    setting = {"prior": PRIOR, "decay": 5, "shrinkage with decay": 5, "change points": 0.05}
    tables = []
    for version in (events, moved, removed):
        orders = drift.with_history(drift.orders_from(items, version, 25), 25)
        # Orders created up to t, whose own outcome is largely still open at t.
        wanted = ((orders.created <= t) & (orders.created > t - 20 * drift.DAY)).to_numpy()
        tables.append((orders.late[wanted].mean(), drift.public_inputs(orders, wanted),
                       *(drift.public_estimates(n, orders, wanted, setting) for n in drift.METHODS[:-1])))
    (late, *full), *others = tables
    assert len(full[0]) > 50
    for changed_late, *rest in others:
        assert changed_late > late  # the outcomes did change
        for a, b in zip(full, rest):
            np.testing.assert_array_equal(a, b)


def test_an_outcome_is_known_after_the_limit(log):
    orders = drift.with_history(drift.orders_from(*log, 25), 25)
    row = orders.iloc[700]
    past = orders[orders.created <= row.created - 25 * drift.DAY]
    assert row.known == (past.vendor == row.vendor).sum() > 0
    assert row.global_rate == pytest.approx(past.late.mean())


def test_periods_leave_time_for_every_outcome():
    for limit in (14, 25, 45):
        for start, following in zip(drift.STARTS, drift.STARTS[1:]):
            assert start < following - limit * drift.DAY
    assert drift.STARTS[-1] == data.OBSERVED[1]


def test_late_means_a_line_still_missing():
    day = lambda n: pd.Timestamp("2018-03-01") + n * drift.DAY
    lines = [("a", "punctual", 10, None), ("b", "punctual", 25, None), ("c", "one line late", 5, None), ("d", "one line late", 26, None),
             ("e", "late line deleted", 5, None), ("f", "late line deleted", None, 8), ("g", "cancelled", None, 3), ("h", "never", None, None)]
    items = pd.DataFrame([{"item": i, "document": d, "vendor": "v"} for i, d, *_ in lines]).set_index("item")
    events = [{"item": i, "activity": a, "time": day(t)} for i, _, received, deleted in lines for a, t in
              [("Create Purchase Order Item", 0), ("Record Goods Receipt", received), ("Delete Purchase Order Item", deleted)] if t is not None]
    orders = drift.orders_from(items, pd.DataFrame(events), 25).set_index("document")
    assert orders.late.to_dict() == {"punctual": 0, "one line late": 1, "late line deleted": 0, "cancelled": 0, "never": 1}
    assert orders.index[orders.cancelled].tolist() == ["cancelled"]


# ── Simulation and scores ──

def test_simulation_is_repeatable_and_split():
    for regime in drift.REGIMES:
        a, b, c = (drift.simulate(regime, 2, p) for p in ("test", "test", "train"))
        assert (a["y"] == b["y"]).all() and (a["y"] != c["y"]).any()
        assert ((a["rate"] > 0) & (a["rate"] < 1)).all()
        assert a["y"].mean() == pytest.approx(a["rate"].mean(), abs=0.03)
    world = drift.simulate("abrupt", 2, "test")
    jumps = np.abs(np.diff(world["rate"], axis=1))
    assert (jumps.argmax(axis=1) + 1 == world["change"]).all() and jumps.max(axis=1) == pytest.approx(0.4)


def test_scores():
    assert drift.brier(0.2, 1) == pytest.approx(0.64)
    assert drift.brier(0.2, 0.5) == pytest.approx(0.5 * 0.64 + 0.5 * 0.04)
    assert drift.calibration([0.15, 0.15, 0.85, 0.85], [0, 1, 1, 1])["error"] == pytest.approx(0.5 * 0.35 + 0.5 * 0.15)
    mean, low, high = drift.interval([0.0, 1.0], [1, 3])
    assert (mean, low, high) == (0.75, 0, 1)
