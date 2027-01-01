"""Compares the damaged copies with each other and with the same 40 undamaged forms, and writes results.json.

    uv run damaged.py <ad-buy-form folder> <folder with the damaged copies> <scores of the whole test part, from evaluate.py>

"null written as text" was added after the run: the model sometimes wrote the word null instead of leaving a value out.
"""
import json
import sys
from pathlib import Path

from data import HEADER, load
from evaluate import costs, readers
from score import money, summary

# What each copy differs from in one thing only. The last two copies have labels of their own, so they stand alone.
COMPARED_WITH = {"image": "clean", "blur": "image", "tilt": "image"}


def without_null_text(reading):
    empty = lambda record: {k: None if isinstance(v, str) and v.strip().lower() == "null" else v for k, v in record.items()}
    return reading and {**reading, "header": empty(reading["header"]), "rows": [empty(row) for row in reading["rows"]]}


def total_kind(read, printed):
    if read is None:
        return "none"
    return "printed" if abs(read - printed) < 0.02 else "original" if abs(read * 1.1 - printed) < 0.02 else "other"


def check_kind(gap):
    return "cannot be known" if gap is None else "noticed" if gap else "adds up"


if __name__ == "__main__":
    root, damaged, clean_scores = sys.argv[1:]
    read_json = lambda path: json.loads(Path(path).read_text("utf-8"))
    labels = read_json(Path(damaged) / "labels.json")
    names = list(labels["image"])
    test = load(root, ("test",))
    docs = {"clean": {n: test[n] for n in names}, **labels}
    runs = {"clean": read_json("private/test-v1.json"), **{c: read_json(f"private/damaged/{c}.json") for c in labels}}
    once = {c: readers(run)[0] for c, run in runs.items()}
    total = lambda reading: money((reading or {"header": {}})["header"].get("gross_amount") or "")
    result = {}
    for c, run in runs.items():
        other = COMPARED_WITH.get(c)
        readings = {n: once[c].get(n) for n in names}
        entries = {n: run["documents"].get(n, {}) for n in names}
        gaps = [check_kind(e.get("gap")) for e in entries.values()]
        r = result[c] = {"compared_with": other, "once": summary(docs[c], readings, other and once[other])}
        r["line_check"] = summary(docs[c], {n: readers(run)[1].get(n) for n in names}, readings)["measures"]
        r["first_answer_adds_up"] = {k: gaps.count(k) for k in sorted(set(gaps))}
        r["null_written_as_text"] = {
            "forms": sum(without_null_text(v) != v for v in readings.values()),
            "scores_when_left_out": {k: v["f1"] for k, v in summary(docs[c], {n: without_null_text(v) for n, v in readings.items()})["measures"].items()},
        }
        if c != "clean":
            r["requests"], r["costs"] = run["requests"], costs(run)
        if c == "missing-page":
            gone = [(n, f) for n in names for f in HEADER if docs["clean"][n]["header"].get(f) and not labels[c][n]["header"].get(f)]
            answers = [(without_null_text(readings[n]) or {"header": {}})["header"].get(f) for n, f in gone]
            r["labels_removed"] = {"header": len(gone), "still_answered": sum(map(bool, answers)), "rows": sum(len(docs["clean"][n]["rows"]) - len(labels[c][n]["rows"]) for n in names)}
        if c == "wrong-total":
            kinds = [f"{total_kind(total(readings[n]), money(labels[c][n]['header']['gross_amount'][0][0]))}, {check_kind(entries[n].get('gap'))}" for n in names]
            asked = [e for e in entries.values() if e.get("second")]
            r["total_and_line_check"] = {k: kinds.count(k) for k in sorted(set(kinds))}
            r["asked_again"] = {"forms": len(asked), "total_changed": sum(total(e["second"]) != total(e["first"]) for e in asked)}
    out = {"data": "public, US political advertising orders. Not quotations.", "test": read_json(clean_scores), "damaged_copies": {"documents": len(names), **result}}
    Path("results.json").write_text(json.dumps(out, indent=1) + "\n", "utf-8")
    for c, r in result.items():
        print(c, {k: round(100 * v["f1"], 1) for k, v in r["once"]["measures"].items()}, r["first_answer_adds_up"], {k: r[k] for k in ("requests", "labels_removed", "total_and_line_check", "asked_again") if k in r})
