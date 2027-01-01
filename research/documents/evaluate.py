"""Turns saved model runs into the two readers of PROTOCOL.md and scores them.

    uv run evaluate.py <ad-buy-form folder> <part> <run.json> [--rules rules.json] [--labels labels.json condition]
"""
import argparse
import json
from pathlib import Path

import numpy as np

from data import load
from score import EMPTY, adds_up, header_counts, money, summary


def readers(run):
    """One call, and one call plus the line check: the second answer counts only when its rows add up."""
    once = {n: d.get("first") for n, d in run["documents"].items()}
    checked = {n: d["second"] if d.get("second") and adds_up(d["second"]) else d.get("first") for n, d in run["documents"].items()}
    return once, checked


def costs(run):
    calls = [c for d in run["documents"].values() for c in (d.get("first"), d.get("second")) if c]
    first = [d["first"]["ms"] / 1000 for d in run["documents"].values() if d.get("first")]
    return {
        "calls_first": len(first), "calls_second": sum("second" in d for d in run["documents"].values()),
        "seconds_median": float(np.median(first)), "seconds_p95": float(np.quantile(first, 0.95)),
        "input_tokens": sum(c["usage"]["inputTokens"] or 0 for c in calls), "output_tokens": sum(c["usage"]["outputTokens"] or 0 for c in calls),
        "answered_after_a_failure": sum(bool(c["failures"]) for c in calls),
        # The reader asks its usual model twice before the older one.
        "answered_by_fallback_model": sum(c["model"] != "gemini-3.1-flash-lite" for c in calls),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("root"); parser.add_argument("part"); parser.add_argument("run")
    parser.add_argument("--rules"); parser.add_argument("--labels", nargs=2)
    args = parser.parse_args()
    run = json.loads(Path(args.run).read_text("utf-8"))
    if args.labels:
        docs = json.loads(Path(args.labels[0]).read_text("utf-8"))[args.labels[1]]
    else:
        docs = load(args.root, (args.part,))
    once, checked = readers(run)
    if args.part == "train":
        docs = {n: d for n, d in docs.items() if n in run["documents"]}
    missing = [n for n in docs if n not in run["documents"]]
    if missing:
        raise SystemExit(f"{len(missing)} documents were not read yet. Finish the run first.")
    result = {"promptVersion": run["promptVersion"], "once": summary(docs, once), "checked": summary(docs, checked, once), "costs": costs(run)}
    if args.rules:
        rules = json.loads(Path(args.rules).read_text("utf-8"))["documents"]
        result["rules"] = summary(docs, rules)
        result["once_against_rules"] = {k: {g: v[g] for g in ("gain", "gain_interval")} for k, v in summary(docs, once, rules)["measures"].items()}
    # Values given for header fields that the pages do not have.
    result["invented_header_values"] = sum(header_counts(d, once.get(n) or EMPTY)[1] - sum(bool((once.get(n) or EMPTY)["header"].get(f)) for f in d["header"]) for n, d in docs.items())
    if args.labels and args.labels[1] == "wrong-total":
        read = {n: money(((once.get(n) or EMPTY)["header"].get("gross_amount")) or "") for n in docs}
        true = {n: money(d["header"]["gross_amount"][0][0]) for n, d in docs.items()}
        result["wrong_total"] = {
            "printed_total_reported": sum(read[n] is not None and abs(read[n] - true[n]) < 0.02 for n in docs),
            "original_total_reported": sum(read[n] is not None and abs(read[n] * 1.1 - true[n]) < 0.02 for n in docs),
            "noticed_by_line_check": sum(run["documents"][n].get("gap") not in (None, 0) for n in docs),
        }
    print(json.dumps(result, indent=2))
