import importlib
import os
import sys
import types

import pytest

from score import adds_up, distance, header_counts, official, official_row_counts, repaired, row_counts, same_date

DOC = {
    "header": {"gross_amount": [("$300.00\n", [0]), ("$300.00", [1])], "contract_num": [("12 34", [0])]},
    "rows": [
        {"channel": ("WXIA", [0]), "program_desc": ("Late\nNews", [0]), "program_start_date": ("02/13/", [0]), "program_end_date": ("02/19/20", [0]), "sub_amount": ("$100.C", [0])},
        {"program_start_date": ("02/13/20", [0]), "program_end_date": ("02/19/20", [0]), "sub_amount": ("$200.00", [0])},
    ],
}
ROWS = [
    {"channel": "WXIA", "program_desc": "Late News", "program_start_date": "02/13/20", "program_end_date": "02/19/20", "sub_amount": "$100.00"},
    {"channel": None, "program_desc": None, "program_start_date": "02/13/20", "program_end_date": "02/19/20", "sub_amount": "200"},
]


def test_official_matching():
    assert official("advertiser", "Smith, for US-Senate", "Smith for US\nSenate")
    assert not official("advertiser", "smith", "Smith")
    assert official("gross_amount", "1000", "$1,000.00") and not official("gross_amount", "", "$1.00")
    assert same_date("2/1/20", "01/02/2020") and not same_date("2/13/20", "02/14/20")
    assert distance("kitten", "sitting") == 3


def test_a_cut_date_is_compared_on_what_is_left():
    assert repaired("program_start_date", "02/13/20", "02/13/") and repaired("program_start_date", "02/13/20", "/20")
    assert not repaired("program_start_date", "02/14/20", "02/13/") and not repaired("program_start_date", "02/13/21", "02/13/20")


def test_counts():
    reading = {"header": {"gross_amount": "300", "contract_num": "1234", "agency": "invented"}, "rows": ROWS}
    assert header_counts(DOC, reading) == (2, 3, 2)
    assert row_counts(DOC, reading) == (2, 2, 2)
    assert official_row_counts(DOC, reading) == (1, 2, 2)
    assert adds_up(reading) and not adds_up({"header": {"gross_amount": "301"}, "rows": ROWS})
    assert adds_up({"header": {}, "rows": ROWS}) is None


def test_one_answer_cannot_match_two_rows():
    twice = {"header": {}, "rows": [DOC["rows"][1], DOC["rows"][1]]}
    assert row_counts(twice, {"header": {}, "rows": ROWS[1:]}) == (1, 1, 2)
    assert official_row_counts(twice, {"header": {}, "rows": ROWS[1:]}) == (2, 2, 2)


def test_a_flexible_answer_is_not_wasted_on_a_vague_row():
    vague, exact = {"sub_amount": ("$5.00", [0])}, {"channel": ("A", [0]), "sub_amount": ("$5.00", [0])}
    answers = [{"channel": "A", "sub_amount": "5"}, {"channel": "B", "sub_amount": "5"}]
    assert row_counts({"header": {}, "rows": [vague, exact]}, {"header": {}, "rows": answers}) == (2, 2, 2)


@pytest.mark.skipif("VRDU_TOOL" not in os.environ, reason="set VRDU_TOOL to a folder with the official scorer")
def test_agrees_with_the_official_scorer():
    """The official files import `vrdu.*` and `editdistance`, so both are provided here."""
    sys.modules["editdistance"] = types.SimpleNamespace(eval=distance)
    package = types.ModuleType("vrdu")
    package.__path__ = [os.environ["VRDU_TOOL"]]
    sys.modules["vrdu"] = package
    tool = importlib.import_module("vrdu.benchmark_utils")
    from data import HEADER, ROW, load
    from score import MEASURES, f1

    docs = dict(list(load(os.environ["VRDU_DATA"]).items())[:60])
    # Answers made from the labels with mistakes, so that matches, misses, repeats and other orders all occur.
    readings = {}
    for n, (name, doc) in enumerate(docs.items()):
        header = {f: v[0][0] if (n + i) % 4 else "wrong" for i, (f, v) in enumerate(doc["header"].items())}
        rows = [{f: v[0] for f, v in row.items()} for i, row in enumerate(doc["rows"]) if i % 5] + [{"channel": "none", "sub_amount": "1"}]
        readings[name] = {"header": header, "rows": rows}
    ours = [sum(MEASURES["all fields, official"](doc, readings[n])[i] for n, doc in docs.items()) for i in range(3)]

    bench = types.SimpleNamespace(
        entity_name_to_match_func={f: getattr(tool, m) for f, m in tool.json.load(open(os.path.join(os.environ["VRDU_DATA"], "main/meta.json")))["entity_name_to_match_func"].items()},
        appearance_pattern_to_entity_names={"unrepeated": HEADER, "repeated": [], "line_item": ROW},
        test_filenames=list(docs),
        annotations={n: [(f, [(t, None, None) for t, _ in v]) for f, v in d["header"].items()] + [(tuple(r), [tuple((t, None, None) for t, _ in r.values())]) for r in d["rows"]] for n, d in docs.items()},
    )
    entity = lambda text: (text, None, None)
    results = {
        n: [(f, entity(v)) for f, v in r["header"].items()] + [(tuple(f for f in ROW if f in row), tuple(entity(row[f]) for f in ROW if f in row)) for row in r["rows"]]
        for n, r in readings.items()
    }
    theirs = tool.evaluate_for_target_entity_names({"results": results}, bench)
    assert ours[0] > 100
    assert f1(ours) == pytest.approx(theirs["f1"])
    assert ours[0] / ours[1] == pytest.approx(theirs["precision"]) and ours[0] / ours[2] == pytest.approx(theirs["recall"])
