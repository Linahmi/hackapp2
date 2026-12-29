"""Runs in seconds on a small fictional log. No dataset needed."""

import numpy as np
import pandas as pd
import pytest

import data
import study

DATES = pd.date_range("2018-04-02", "2018-07-16", freq="7D")


@pytest.fixture(scope="module")
def log():
    """40 fictional vendors, half slow and half fast, in two spend areas."""
    rng = np.random.default_rng(1)
    items, events = [], []
    for n in range(4000):
        vendor = int(rng.integers(40))
        name, value = f"item{n}", float(rng.lognormal(6, 1))
        created = pd.Timestamp("2018-01-01") + pd.Timedelta(days=rng.uniform(0, 210))
        items.append({"item": name, "company": "c", "vendor": f"v{vendor}", "spend_area": f"area{vendor % 2}", "sub_spend_area": "s",
                      "document_type": "Standard PO", "item_type": "Standard", "category": "3-way", "document": f"d{n // 3}", "needs_receipt": "true"})
        received = created + pd.Timedelta(days=rng.exponential(40 if vendor < 20 else 10))
        for activity, time in [("Create Purchase Order Item", created), ("Vendor creates invoice", created),
                               ("Record Goods Receipt", received), ("Record Invoice Receipt", received + study.DAY)]:
            events.append({"item": name, "activity": activity, "user": "user_1", "value": value, "time": time})
        if n % 10 == 0:  # a later change of value, which an earlier snapshot must not show
            events.append({"item": name, "activity": "Change Price", "user": "user_1", "value": value * 100, "time": created + 20 * study.DAY})
    return data.clean(pd.DataFrame(items), pd.DataFrame(events))


@pytest.fixture(scope="module")
def rows(log):
    train, tiers = study.build(*log, DATES[:8])
    test, _ = study.build(*log, DATES[11:], tiers)
    return train, test


def test_features_ignore_everything_after_the_snapshot(log):
    items, events = log
    t = DATES[6]
    full = study.features(items, events, t)
    assert len(full) > 100
    pd.testing.assert_frame_equal(full, study.features(items, events[events.time <= t], t))
    # Items that do not exist yet must not matter either.
    known = events[(events.time <= t) & (events.activity == "Create Purchase Order Item")].item
    pd.testing.assert_frame_equal(full, study.features(items[items.index.isin(known)], events[events.time <= t], t))


def test_the_label_does_not_reach_the_features(log):
    items, events = log
    t = DATES[6]
    before = study.features(items, events, t)
    moved = events.copy()  # everything after the snapshot happens a year later: all labels change
    moved.loc[moved.time > t, "time"] += 365 * study.DAY
    pd.testing.assert_frame_equal(before, study.features(items, moved, t))
    assert study.labels(before, events, t).mean() < 1 == study.labels(before, moved, t).mean()


def test_vendor_history_only_uses_known_outcomes():
    """By hand: at day 50, the item of day 20 is 30 days old and counts; the item of day 30 is only 20 days old and does not."""
    start = pd.Timestamp("2018-01-01")
    rows = [("late", 20, None), ("on time", 20, 32), ("undecided", 30, None), ("fast", 20, 25)]
    items = pd.DataFrame([{"item": n, "vendor": "v", "document": n} for n, *_ in rows]).set_index("item")
    events = pd.DataFrame([{"item": n, "activity": a, "user": "u", "value": 1.0, "time": start + d * study.DAY}
                           for n, c, r in rows for a, d in (("Create Purchase Order Item", c), ("Record Goods Receipt", r)) if d is not None])
    out = study.features(items, events, start + 50 * study.DAY)
    assert set(out.index) == {"late", "undecided"}
    assert (out.vendor_history == 2).all()  # "fast" never waited 11 days
    assert out.vendor_delay_rate.tolist() == pytest.approx([0.5, 0.5])


def test_periods_and_lists_do_not_overlap(rows):
    train, validation, test = study.SPLITS.values()
    window = study.WINDOW * study.DAY
    assert train[-1] + window < validation[0] and validation[-1] + window < test[0]
    assert test[-1] + window < data.OBSERVED[1]
    keys = [set(zip(r.snapshot, r.spend_area)) for r in rows]
    assert not keys[0] & keys[1]
    assert not {"late", "grade", "repriced_later", "value"} & set(study.COLUMNS)


def test_models_learn_the_signal_and_shuffled_labels_do_not(rows):
    train, test = rows
    small = dict(trees=60, leaves=7, min_leaf=50)
    chance = study.random_order(test)["ndcg@10"].mean()
    for ranker in (True, False):
        score = study.fit_lightgbm(train, study.COLUMNS, ranker, **small)[0]
        assert study.evaluate(test, score(test))["ndcg@10"].mean() > chance + 0.1
        assert abs(study.shuffled_auc(train, test, ranker, **small) - 0.5) < 0.05
    mixed = study.shuffled(train, 0)
    assert mixed.groupby("group").grade.sum().equals(train.groupby("group").grade.sum())
    assert not mixed.grade.equals(train.grade)


def test_contributions_add_up_to_the_score(rows):
    train, test = rows
    for ranker in (True, False):
        booster = study.fit_lightgbm(train, study.COLUMNS, ranker, trees=20)[2]
        x = booster.prepare(test)
        np.testing.assert_allclose(booster.predict(x, pred_contrib=True).sum(axis=1), booster.predict(x, raw_score=True), atol=1e-6)


def test_metrics_by_hand():
    rows = pd.DataFrame({"snapshot": 0, "spend_area": "a", "grade": [0, 3, 1, 0], "tie": [0, 1, 2, 3]})
    result = study.evaluate(rows, [4, 3, 2, 1], min_list=4).iloc[0]
    dcg, ideal = 7 / np.log2(3) + 1 / 2, 7 + 1 / np.log2(3)
    assert result["ndcg@5"] == pytest.approx(dcg / ideal)
    assert result["mrr"] == 0.5
    assert study.evaluate(rows, [1, 4, 3, 2], min_list=4).iloc[0]["ndcg@10"] == 1


XES = """<?xml version="1.0"?>{doctype}<log><string key="concept:name" value="log"/><trace>
<string key="concept:name" value="7_1"/><string key="Vendor" value="v"/><string key="Goods Receipt" value="true"/>
<event><string key="concept:name" value="Create Purchase Order Item"/><string key="org:resource" value="user_1"/>
<float key="Cumulative net worth (EUR)" value="12.5"/><date key="time:timestamp" value="2018-01-02T12:53:00.000Z"/></event></trace></log>"""


def test_conversion(tmp_path):
    source = tmp_path / "log.xes"
    source.write_text(XES.format(doctype=""))
    data.convert(source, tmp_path)
    items, events = data.load(tmp_path)
    assert items.to_dict("records") == [{"item": "7_1", "vendor": "v", "needs_receipt": "true"}]
    assert events.iloc[0].tolist() == ["7_1", "Create Purchase Order Item", "user_1", 12.5, pd.Timestamp("2018-01-02 12:53")]


def test_untrusted_files_are_refused(tmp_path):
    source = tmp_path / data.XES
    source.write_text(XES.format(doctype='<!DOCTYPE log [<!ENTITY a "aaaa">]>'))
    with pytest.raises(ValueError, match="DOCTYPE"):
        data.convert(source, tmp_path)
    with pytest.raises(ValueError, match="bytes"):
        data.load(tmp_path)
