"""Scores readings against the labels, with the official rules and with repaired rows. See PROTOCOL.md.

    uv run score.py <ad-buy-form folder> <part> <predictions.json> [<predictions.json> to compare with]

A prediction is {"header": {field: text or None}, "rows": [{field: text or None}]}.
"""
import json
import re
import sys
from datetime import datetime

import numpy as np

from data import HEADER, ROW, load

FORMATS = ["%m/%d/%y", "%m/%d/%Y", "%m/%d", "%b%d/%y", "%m-%d-%Y", "%m-%d-%y", "%B%d,%Y", "%Y/%m/%d"]
CORE = ["program_start_date", "program_end_date", "sub_amount"]


def alnum(text):
    return re.sub(r"[^0-9a-zA-Z]", "", text)


def parse_date(text):
    text = re.sub(r"[^0-9a-zA-Z/\-,]", "", text)
    for pattern in FORMATS:
        try:
            # A leap day without a year is no date in 1900, as in the official code.
            return datetime.strptime(text, pattern).date()
        except ValueError:
            pass
    return None


def same_date(a, b):
    a_date, b_date = parse_date(a), parse_date(b)
    if not a_date or not b_date:
        return alnum(a) == alnum(b)
    return a_date.year == b_date.year and (a_date.month, a_date.day) in {(b_date.month, b_date.day), (b_date.day, b_date.month)}


def money(text):
    try:
        return float(re.sub(r"[^0-9.]", "", text))
    except ValueError:
        return None


def same_price(a, b):
    a, b = money(a), money(b)
    return a is not None and b is not None and abs(a - b) <= 0.01


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (x != y))
    return row[-1]


def official(field, answer, label):
    answer, label = " ".join(answer.split()), " ".join(label.split())
    if "date" in field or "flight" in field:
        return same_date(answer, label)
    if "amount" in field:
        return same_price(answer, label)
    if field == "tv_address":
        return distance(answer, label) <= 3
    if field == "contract_num":
        return re.sub(r"\D", "", answer) == re.sub(r"\D", "", label)
    return alnum(answer) == alnum(label)


def repaired(field, answer, label):
    if official(field, answer.lower(), label.lower()) or official(field, answer, label):
        return True
    if "date" not in field or parse_date(label) and re.search(r"\d\D+\d+\D+\d", label):
        return False
    # The label was cut off, for example "02/13/" or "/20": compare the parts that are left.
    date, left = parse_date(answer), [int(x) for x in re.findall(r"\d+", label)]
    if not date or not left:
        return False
    parts = [date.month, date.day, date.year % 100]
    return any(parts[i : i + len(left)] == left for i in range(4 - len(left)))


def filled(record):
    return {field: value for field, value in record.items() if value and value.strip()}


def header_counts(doc, reading, fields=HEADER):
    answers = {f: v for f, v in filled(reading["header"]).items() if f in fields}
    right = sum(any(official(f, v, text) for text, _ in doc["header"].get(f, [])) for f, v in answers.items())
    return right, len(answers), sum(f in doc["header"] for f in fields)


def official_row_counts(doc, reading):
    """As the official scorer: fields must be listed in the label's order, and an answer can match several labels."""
    answers = [tuple((f, row[f]) for f in ROW if row.get(f)) for row in map(filled, reading["rows"])]
    answers = [a for a in answers if a]
    used, right = set(), 0
    for label in doc["rows"]:
        for i, answer in enumerate(answers):
            if [f for f, _ in answer] == list(label) and all(official(f, v, label[f][0]) for f, v in answer):
                right += 1
                used.add(i)
                break
    # Its precision divides by matched labels plus unused answers. Equal answers count as used together.
    unused = sum(a not in [answers[i] for i in used] for a in answers)
    return right, right + unused, len(doc["rows"])


def match_rows(doc, reading, fields=ROW):
    """One answer per labelled row, any order: the largest possible number of pairs.

    Returns the answers that have one of the fields, which of them are right, and the number of labelled rows."""
    labels = [r for r in ({f: v[0] for f, v in row.items() if f in fields} for row in doc["rows"]) if r]
    answers = [r for r in ({f: v for f, v in filled(row).items() if f in fields} for row in reading["rows"]) if r]
    fits = [[i for i, a in enumerate(answers) if all(f in a and repaired(f, a[f], v) for f, v in label.items())] for label in labels]
    owner = {}

    def place(label, seen):
        for i in fits[label]:
            if i not in seen:
                seen.add(i)
                if i not in owner or place(owner[i], seen):
                    owner[i] = label
                    return True
        return False

    for n in range(len(labels)):
        place(n, set())
    return answers, [i in owner for i in range(len(answers))], len(labels)


def row_counts(doc, reading, fields=ROW):
    answers, right, labelled = match_rows(doc, reading, fields)
    return sum(right), len(answers), labelled


def together(*counts):
    return lambda doc, reading: tuple(map(sum, zip(*(count(doc, reading) for count in counts))))


MEASURES = {
    "header, official": header_counts,
    "all fields, official": together(header_counts, official_row_counts),
    "rows, repaired": row_counts,
    "rows, dates and amount": lambda doc, reading: row_counts(doc, reading, CORE),
}


def f1(counts):
    right, answered, labelled = np.moveaxis(np.asarray(counts, float), -1, 0)
    return 2 * right / np.maximum(answered + labelled, 1)


def adds_up(reading):
    """Whether the rows add up to the total. None when it cannot be known."""
    total = money(reading["header"].get("gross_amount") or "")
    amounts = [money(row.get("sub_amount") or "") for row in reading["rows"]]
    if total is None or not amounts or None in amounts:
        return None
    return abs(sum(amounts) - total) < 0.02


EMPTY = {"header": {}, "rows": []}


def counts_for(docs, readings):
    return {name: np.array([count(doc, readings.get(n) or EMPTY) for n, doc in docs.items()]) for name, count in MEASURES.items()}


def summary(docs, readings, other=None):
    """`other` is compared on the same resampled documents."""
    counts, base = counts_for(docs, readings), other and counts_for(docs, other)
    draws = np.random.default_rng(0).integers(0, len(docs), (2000, len(docs)))
    result = {}
    for name, c in counts.items():
        right, answered, labelled = c.sum(0).tolist()
        boot = f1(c[draws].sum(1))
        result[name] = {
            "f1": float(f1(c.sum(0))), "interval": np.quantile(boot, [0.025, 0.975]).tolist(),
            "precision": right / max(answered, 1), "recall": right / max(labelled, 1), "right": right, "answered": answered, "labelled": labelled,
        }
        if base:
            result[name]["gain"] = float(f1(c.sum(0)) - f1(base[name].sum(0)))
            result[name]["gain_interval"] = np.quantile(boot - f1(base[name][draws].sum(1)), [0.025, 0.975]).tolist()
    fields = {f: float(f1(np.array([header_counts(d, readings.get(n) or EMPTY, [f]) for n, d in docs.items()]).sum(0))) for f in HEADER}
    sums = [adds_up(readings.get(n) or EMPTY) for n in docs]
    return {
        "documents": len(docs), "unread": sum(not readings.get(n) for n in docs), "measures": result, "header_fields": fields,
        "adds_up": {"yes": sums.count(True), "no": sums.count(False), "unknown": sums.count(None)},
    }


if __name__ == "__main__":
    root, part, *files = sys.argv[1:]
    docs = load(root, (part,))
    runs = [json.loads(open(f, encoding="utf-8").read())["documents"] for f in files]
    print(json.dumps(summary(docs, *runs), indent=2))
