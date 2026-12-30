import numpy as np
import pytest

import confidence
from confidence import curve, draws, grid, in_text, judge, learn_then_test, naive, out_of_fold, risk_control, share_at, study

DOC = {
    "text": "Advertiser: Smith for Senate\nContract Dates 1/2/20 - 1/9/20\nTotal $1,300.00\n1 WABC 1/2/20 1/9/20 News\n$1,300.00",
    "header": {"advertiser": [("Smith for Senate", None)], "gross_amount": [("$1,300.00", None)]},
    "rows": [{"program_start_date": ("1/2/20", None), "program_end_date": ("1/9/20", None), "sub_amount": ("$1,300.00", None)}],
}
ROW = {"channel": "WABC", "program_desc": "News", "program_start_date": "1/2/20", "program_end_date": "1/9/20", "sub_amount": "$1,300.00"}
EMPTY_ROW = dict.fromkeys(ROW)


def reading(header, rows, sure=90):
    return {"header": header, "rows": rows, "confidence": {"header": {f: sure for f in header}, "rows": [sure] * len(rows)}}


def test_signals_of_a_small_document():
    first = reading({"advertiser": "Smith for Senate", "gross_amount": "$1,300.00", "product": "Jones", "agency": None}, [ROW, EMPTY_ROW, ROW | {"sub_amount": "$300.00"}])
    second = reading({"advertiser": "SMITH", "gross_amount": "1300.00", "product": "Jones", "agency": None}, [ROW])
    judged = judge(DOC, first, second)
    header = {v["field"]: v for v in judged["header"]}
    assert set(header) == {"advertiser", "gross_amount", "product"}
    # A value without a label counts as wrong.
    assert [header[f]["right"] for f in header] == [True, True, False]
    assert [header[f]["second reading"] for f in header] == [0, 1, 1]
    assert [header[f]["text check"] for f in header] == [1, 1, 0]
    # The row without dates and amount is left out. $300.00 is only the end of a larger number.
    assert [(v["right"], v["second reading"], v["text check"]) for v in judged["rows"]] == [(True, 1, 1), (False, 0, 0)]
    assert {v["arithmetic"] for v in judged["header"] + judged["rows"]} == {0.5}
    assert judged["header"][0]["document repeated"] == pytest.approx(3 / 5)


def test_a_failed_second_reading_is_unknown():
    assert judge(DOC, reading({"advertiser": "Smith for Senate"}, []), None)["header"][0]["second reading"] == 0.5


def test_signals_do_not_look_at_the_labels():
    first = reading({"advertiser": "Smith for Senate", "gross_amount": "$1,300.00"}, [ROW])
    other = DOC | {"header": {"advertiser": [("Jones", None)]}, "rows": []}
    strip = lambda judged: [{k: v for k, v in x.items() if k != "right"} for x in judged["header"] + judged["rows"]]
    assert strip(judge(DOC, first, first)) == strip(judge(other, first, first))


def test_numbers_are_found_whole():
    assert in_text("gross_amount", "$300.00", "Total $300.00.")
    assert not in_text("contract_num", "1234", "Contract 91234")
    assert in_text("tv_address", "1 Main St\nTown, NY 10001", "1 MAIN ST TOWN NY 10001")


def test_equal_scores_are_accepted_together():
    score, right = np.array([3.0, 2, 2, 1]), np.array([True, True, False, True])
    accepted, wrong, at = curve(score, right)
    assert (accepted.tolist(), wrong.tolist(), at.tolist()) == ([[1, 3, 4]], [[0, 1, 1]], [3, 2, 1])
    assert share_at(score, right, 0.25)[0] == 1 and share_at(score, right, 0.2)[0] == 0.25
    assert naive(score, right, 0.2) == 3
    # A weight counts a value as often as its document was drawn.
    assert share_at(score, right, 0.4, np.array([[1.0, 1, 1, 0]]))[0] == 1


def world(rng, documents, per_document=8, shift=0.0):
    """Values whose chance of being right is their score, shared in part by the whole document. `shift` makes the scores too optimistic."""
    mood = np.repeat(rng.normal(0, 0.7, documents), per_document)
    x = 2.2 + mood + rng.normal(0, 1.2, documents * per_document)
    chance = lambda v: 1 / (1 + np.exp(-v))
    return chance(x), rng.random(len(x)) < chance(x - shift), np.repeat(np.arange(documents), per_document)


def promises(shift, runs=200, limit=0.05):
    rng = np.random.default_rng(1)
    thresholds = grid(world(rng, 170)[0])
    score, right, _ = world(rng, 20_000, shift=shift)
    unchecked, tested_rates, naive_rates = [], [], []
    for run in range(runs):
        s, r, d = world(rng, 100)
        unchecked.append((~right & (score >= risk_control(s, r, d, 100, limit))).mean())
        for rates, t in ((tested_rates, learn_then_test(s, r, draws({"documents": 100, "document": d}, 300, run), thresholds, limit)), (naive_rates, naive(s, r, limit))):
            take = score >= t
            rates.append((~right[take]).mean() if take.any() else 0.0)
    return np.mean(unchecked), np.mean(np.array(tested_rates) > limit), np.mean(np.array(naive_rates) > limit)


def test_promises_hold_when_nothing_changes():
    unchecked, broken, naive_broken = promises(0)
    assert 0.035 < unchecked < 0.052  # holds on average, without being far too careful
    assert broken < 0.16  # meant to be 10%, approximately
    assert naive_broken > 0.35  # the plain choice breaks its promise about every second time


def test_promises_break_when_documents_change():
    unchecked, broken, _ = promises(0.8)
    assert unchecked > 0.055 and broken > 0.5


def part(seed, documents):
    rng = np.random.default_rng(seed)
    score, right, document = world(rng, documents)
    noise = lambda: (score + rng.normal(0, 0.15, len(score)) > 0.8).astype(float)
    columns = {"stated confidence": np.round(np.clip(score + rng.normal(0, 0.3, len(score)), 0, 1), 1), "second reading": noise(), "text check": noise(), "arithmetic": noise(), "agrees with rules": noise(), "document repeated": noise(), "accept all": np.zeros(len(score)), "rows": np.ones(len(score)), "field": np.where(rng.random(len(score)) < 0.5, "a", "b")}
    columns["checks passed"] = columns["second reading"] + columns["text check"] + columns["arithmetic"]
    return columns | {"right": right, "document": document, "documents": documents, "labelled": len(right)}


def test_the_whole_study_runs_and_decides(monkeypatch):
    monkeypatch.setattr(confidence, "DRAWS", 100)
    parts = {"train": part(1, 170), "valid": part(2, 100), "test": part(3, 159)}
    result = study(parts)
    assert result["limit"] == 0.05 and "decision" in result
    assert "decision" not in study({k: parts[k] for k in ("train", "valid")})
    assert result["test"]["share_accepted_at"]["accept all"]["5.0%"]["share"] == 0
    assert result["test"]["share_accepted_at"]["logistic regression"]["5.0%"]["share"] > result["test"]["share_accepted_at"]["second reading"]["5.0%"]["share"]
    # The test labels change no threshold.
    assert study(parts | {"test": parts["test"] | {"right": ~parts["test"]["right"]}})["thresholds"] == result["thresholds"]


def test_out_of_fold_scores_ignore_the_labels_of_their_own_document():
    train = part(1, 60)
    changed = train | {"right": np.where(train["document"] == 7, ~train["right"], train["right"])}
    own = train["document"] == 7
    assert np.allclose(out_of_fold(train)["LightGBM"][own], out_of_fold(changed)["LightGBM"][own])
