"""Baseline without a model: the PDF's own text plus regular expressions.

    uv run --with pypdf==7.4.2 evals/quotations/baseline/regex_reader.py <folder> <predictions.json>

Score the output with scripts/score-quotations.mjs --predictions. The rules were tuned on synthetic/dev only.
A scan or a photo has no text, so nothing can be read from it.
"""
import hashlib
import json
import math
import re
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path

from pypdf import PdfReader

CURRENCY = r"(?:CHF|EUR|GBP|USD|Fr\.|€|£|\$)"
NUMBER = r"\d[\d.,'’\u202f\u00a0]*(?: \d{3}(?!\d)[\d.,]*)*"
MONEY = rf"(?:{CURRENCY}\s?{NUMBER}|{NUMBER}\s?{CURRENCY})"
CODES = {"Fr.": "CHF", "€": "EUR", "£": "GBP", "$": "USD"}
MONTHS = [
    ("jan", "gen"), ("feb", "fév"), ("mar", "mär"), ("apr", "avr"), ("may", "mai", "mag"), ("jun", "juin", "giu"),
    ("jul", "juil", "lug"), ("aug", "août", "ago"), ("sep", "set"), ("oct", "okt", "ott"), ("nov",), ("dec", "dez", "déc", "dic"),
]
LEAD = r"(?:lead time|delivery time|lieferzeit|lieferfrist|délai de livraison|tempi di consegna|termini di consegna)"
MOQ = r"(?:minimum order(?: quantity)?|moq|mindestbestellmenge|quantité minimale(?: de commande)?|quantità minima(?: d'ordine)?)"
VALID = r"(?:valid until|gültig bis|valable jusqu'au|valido fino al)"
TERMS = r"(?:payment terms|terms of payment|zahlungsbedingungen|conditions de paiement|condizioni di pagamento)"
# The first pattern that matches wins, so the amount before VAT comes first.
TOTALS = [
    r"(?:total excluding vat|total excl\.? vat|net total|total exkl\. mwst\.|nettobetrag|total ht|totale iva esclusa)",
    r"(?:total including vat|grand total|gesamtbetrag(?: inkl\. mwst\.)?|total ttc|totale iva inclusa|total|gesamt|totale)",
]


def number(text):
    digits = re.sub(r"[^\d.,]", "", text).strip(".,")
    # A separator followed by one or two digits at the end is the decimal point.
    decimal = re.search(r"[.,](\d{1,2})$", digits)
    whole = re.sub(r"\D", "", digits[: decimal.start()] if decimal else digits)
    return float(f"{whole or 0}.{decimal[1] if decimal else 0}")


def tidy(value):
    return int(value) if value is not None and value == int(value) else value


def after(label, text):
    found = re.search(rf"^{label}\s*:?\s*(.+)$", text, re.I | re.M)
    return found[1].strip() if found else None


def read_date(text, american):
    if m := re.search(r"(\d{4})-(\d\d)-(\d\d)", text):
        parts = m.groups()
    elif m := re.search(r"(\d{1,2})[./](\d{1,2})[./](\d{4})", text):
        parts = (m[3], m[1], m[2]) if american else (m[3], m[2], m[1])
    else:
        year = re.search(r"\b\d{4}\b", text)
        day = re.search(r"\b\d{1,2}(?=\D)", text)
        month = next((i for i, names in enumerate(MONTHS, 1) if any(re.search(rf"\b{n}", text, re.I) for n in names)), None)
        if not (year and day and month):
            return None
        parts = (year[0], month, day[0])
    try:
        return date(*map(int, parts)).isoformat()
    except ValueError:
        return None


def lead_days(text):
    if not text or re.search(r"\d{4}", text):
        return None
    amounts = [int(n) for n in re.findall(r"\d+", text)]
    if not amounts:
        return None
    if re.search(r"working|business|arbeitstage|ouvrés|lavorativi", text, re.I):
        return math.ceil(max(amounts) * 7 / 5)
    for pattern, days in ((r"week|woche|semaine|settiman", 7), (r"month|monat|mois|mes[ei]", 30), (r"day|tag|jour|giorn", 1)):
        if re.search(pattern, text, re.I):
            return max(amounts) * days
    return None


def read(text):
    total = None
    for label in TOTALS:
        if m := re.search(rf"^{label}\s*:?\s*({MONEY})\s*$", text, re.I | re.M):
            total = number(m[1])
            break
    rows = re.findall(rf"^.+?\s(\d[\d.,'’\u202f]*)\s({MONEY})(?:\s{MONEY})?\s*$", text, re.M)
    rows = [r for r in rows if not re.search(CURRENCY, r[0])]
    rows += re.findall(rf"^({NUMBER}) (?:pieces|units|pcs|Stück|pièces|pezzi)\b.*?({MONEY})", text, re.M | re.I)
    quantity, unit = (number(rows[0][0]), number(rows[0][1])) if len(rows) == 1 else (None, None)
    symbols = [CODES.get(s, s) for s in re.findall(CURRENCY, text)]
    valid = after(VALID, text)
    moq = after(MOQ, text)
    moq = re.match(r"\d+", moq) if moq else None
    return {
        "currency": max(set(symbols), key=symbols.count) if symbols else None,
        "unitPrice": tidy(unit),
        "totalPrice": tidy(total),
        "quantity": tidy(quantity),
        "leadTimeDays": lead_days(after(LEAD, text)),
        "moq": int(moq[0]) if moq else None,
        "validUntil": read_date(valid, "USA" in text) if valid else None,
        "paymentTerms": after(TERMS, text),
    }


def main(folder, output):
    documents = {}
    for path in sorted(Path(folder).iterdir()):
        if path.suffix.lower() not in {".pdf", ".png", ".jpg", ".jpeg", ".webp"}:
            continue
        start = time.perf_counter()
        text = "\n".join(p.extract_text() for p in PdfReader(path).pages) if path.suffix.lower() == ".pdf" else ""
        values = read(text) if text.strip() else None
        documents[path.name] = {
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "readAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "model": None,
            "values": values,
            "evidence": None,
            "error": None if values else "no text layer",
            "latencyMs": round((time.perf_counter() - start) * 1000),
        }
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    Path(output).write_text(json.dumps({"promptVersion": "regex-baseline", "documents": documents}, ensure_ascii=False, indent=2) + "\n", "utf-8")


main(*sys.argv[1:])
