"""Baseline without a model: the dataset's recognised text and regular expressions, tuned on the training part only.

    uv run rules.py <ad-buy-form folder> <part> <predictions.json>
"""
import json
import re
import sys

from data import HEADER, load

DATE = r"(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|[A-Z][a-z]{2}\d{2}/\d{2})"
MONEY = r"\$[\d,]+(?:\.\d{2})?"


# Words that are labels themselves: the value stands elsewhere, so nothing is reported.
LABEL = re.compile(r"(?:.*[:#]|Name|Code|Brand|Buyer|Product|Demo|CO-OP|Agency|Advertiser|Entered By|Order Brand|Agency (?:Code|Ref)|Estimate.*|External.*|Alt Order.*|P\.?O\.? Box.*|.*\$[\d,.]+|[\d/. -]+)$", re.I)


def beside(label, text):
    """The value on the line of the label, or on one of the next two lines."""
    for found in re.finditer(rf"^{label}\b:?[ ]*(.*)\n(.*)\n(.*)$", text, re.M):
        for value in found.groups():
            value = value.replace("Sales T & C: www.gray.tv/advertising", "").strip()
            if value and not LABEL.match(value):
                return value
    return None


def first(pattern, text, flags=re.M):
    found = re.search(pattern, text, flags)
    return found[1].strip() if found else None


def read(text):
    amounts = re.findall(MONEY, text)
    flight = re.search(rf"(?:Contract Dates|Flight(?: Dates)?|Order Flight):?\s*({DATE})\s*-\s*({DATE})", text) or re.search(rf"({DATE})\s*-\s*({DATE})", text)
    header = {
        "advertiser": beside("Advertiser(?: Name)?", text),
        "agency": beside("(?:And|Agency(?: Name)?)", text),
        "contract_num": first(r"(?<!Alt )(?:Contract ?/? Revision|Contract #|Order ?/ ?Rev|Order #|Contract Number|Invoice #):?\s*(\d{5,})\b", text)
        or first(r"^(\d{6,8})(?: ?/.*)?$", text),
        "flight_from": flight and flight[1],
        "flight_to": flight and flight[2],
        # Nothing on an order is larger than its gross total.
        "gross_amount": max(amounts, key=lambda a: float(re.sub(r"[$,]", "", a) or 0), default=None),
        "product": beside("Product(?: Desc)?", text),
        "property": first(r"\b([KW][A-Z]{2,3}(?:-TV)?)\b", text),
        "tv_address": first(r"^(\d+ .+\n.+,? [A-Z]{2},? \d{5}(?:-\d{4})?|P\.?O\.? ?Box.+\n.+ \d{5}(?:-\d{4})?)$", text, re.M | re.I),
    }
    rows = [
        {"channel": channel, "program_start_date": start, "program_end_date": end, "program_desc": programme}
        for channel, start, end, programme in re.findall(rf"^(?:[A-Z] )?\d+ (\S+) ({DATE}) ({DATE}) (.+)$", text, re.M)
    ]
    rows += [
        {"program_start_date": start, "program_end_date": end, "sub_amount": amount}
        for start, end, amount in re.findall(rf"^({DATE})\s*-\s*({DATE})\b.*?({MONEY})$", text, re.M)
    ]
    # The amounts stand apart from the rows in this text, after the number of spots.
    paid = re.findall(rf"^(?:NM|CM|[A-Z]{{2}})\s+\d+\s+({MONEY})$", text, re.M)
    if len(paid) == len(rows):
        rows = [row | {"sub_amount": amount} for row, amount in zip(rows, paid)]
    return {"header": {field: header[field] for field in HEADER}, "rows": rows}


if __name__ == "__main__":
    root, part, out = sys.argv[1:]
    documents = {name: read(doc["text"]) for name, doc in load(root, (part,)).items()}
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"reader": "rules", "documents": documents}, f, indent=1)
