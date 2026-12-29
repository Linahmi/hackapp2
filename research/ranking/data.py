"""Verify the BPI Challenge 2019 log, convert it once to parquet, and audit it.

The file is untrusted: it is streamed, any DOCTYPE (so any entity) is refused, and values are only stored as data.
"""

import hashlib
from pathlib import Path
from xml.parsers import expat

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

SIZE = 728_558_522
MD5 = "4eb909242351193a61e1c15b9c3cc814"
XES = "BPI_Challenge_2019.xes"

ITEM_KEYS = {
    "concept:name": "item", "Company": "company", "Vendor": "vendor", "Spend area text": "spend_area",
    "Sub spend area text": "sub_spend_area", "Document Type": "document_type", "Item Type": "item_type",
    "Item Category": "category", "Purchasing Document": "document", "Goods Receipt": "needs_receipt",
}
EVENT_KEYS = {
    "concept:name": "activity", "org:resource": "user",
    "Cumulative net worth (EUR)": "value", "time:timestamp": "time",
}
EVENT_SCHEMA = pa.schema([("item", pa.string()), ("activity", pa.string()), ("user", pa.string()),
                          ("value", pa.float64()), ("time", pa.timestamp("ms"))])


def verify(path: Path) -> None:
    if path.stat().st_size != SIZE:
        raise ValueError(f"{path}: expected {SIZE} bytes, found {path.stat().st_size}")
    with path.open("rb") as f:
        if hashlib.file_digest(f, "md5").hexdigest() != MD5:
            raise ValueError(f"{path}: MD5 mismatch")


def convert(xes: Path, folder: Path, batch: int = 200_000) -> None:
    items, events, trace, event = [], [], None, None
    depth = 0  # XES lets attributes nest; only direct children of a trace or event count

    def start(tag, attrs):
        nonlocal trace, event, depth
        if tag == "trace":
            trace, depth = {}, 0
        elif tag == "event":
            event, depth = {}, 0
        elif trace is not None:
            depth += 1
            if depth == 1:
                target, keys = (trace, ITEM_KEYS) if event is None else (event, EVENT_KEYS)
                if (name := keys.get(attrs.get("key"))):
                    target[name] = attrs["value"]

    def end(tag):
        nonlocal trace, event, depth
        if tag == "event":
            # The item's own name comes before its events in this log; a missing one raises here.
            events.append({"item": trace["item"], **event, "value": float(event["value"])})
            event = None
            if len(events) >= batch:
                flush()
        elif tag == "trace":
            items.append(trace)
            trace = None
        elif trace is not None:
            depth -= 1

    def flush():
        table = pd.DataFrame(events)
        table["time"] = pd.to_datetime(table["time"], format="ISO8601", utc=True).dt.tz_localize(None).dt.as_unit("ms")
        writer.write_table(pa.Table.from_pandas(table, EVENT_SCHEMA, preserve_index=False))
        events.clear()

    def refuse(*_):
        raise ValueError("DOCTYPE is not allowed")

    parser = expat.ParserCreate()
    parser.StartElementHandler, parser.EndElementHandler = start, end
    parser.StartDoctypeDeclHandler = refuse
    partial = folder / "events.partial.parquet"
    with pq.ParquetWriter(partial, EVENT_SCHEMA) as writer, xes.open("rb") as f:
        parser.ParseFile(f)
        if events:
            flush()
    pd.DataFrame(items).to_parquet(folder / "items.parquet")
    partial.replace(folder / "events.parquet")  # last, so a stopped conversion is never taken for a finished one


def load(folder: Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    if not (folder / "events.parquet").exists():
        verify(folder / XES)
        convert(folder / XES, folder)
    return pd.read_parquet(folder / "items.parquet"), pd.read_parquet(folder / "events.parquet")


OBSERVED = (pd.Timestamp("2018-01-01"), pd.Timestamp("2019-01-17"))
# The supplier dates these documents; the buyer only learns of them when the invoice is recorded.
BACKDATED = ["Vendor creates invoice", "Vendor creates debit memo"]


def clean(items: pd.DataFrame, events: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Items that wait for goods, and the events a buyer could have seen when they happened."""
    items = items[items.needs_receipt == "true"].set_index("item").drop(columns="needs_receipt")
    items["spend_area"] = items.spend_area.str.strip().replace("", "(blank)")
    keep = events.time.between(*OBSERVED, inclusive="left") & ~events.activity.isin(BACKDATED) & events.item.isin(items.index)
    events = events[keep].astype({"activity": "category", "user": "category"})
    created = events.item[events.activity == "Create Purchase Order Item"]
    return items[items.index.isin(created)], events[events.item.isin(created)].reset_index(drop=True)


def audit(items: pd.DataFrame, events: pd.DataFrame) -> dict:
    kept, seen = clean(items, events)
    outside = ~events.time.between(*OBSERVED, inclusive="left")
    first = lambda activity: seen[seen.activity == activity].groupby("item").time.min()
    received = kept.index.isin(first("Record Goods Receipt").index)
    deleted = kept.index.isin(first("Delete Purchase Order Item").index)
    counts = lambda s: {str(k): int(v) for k, v in s.value_counts().items()}
    return {
        "items": len(items), "events": len(events), "vendors": items.vendor.nunique(), "documents": items.document.nunique(),
        "items_by_category": counts(items.category), "items_by_company": counts(items.company),
        "events_before_2018": int((events.time < OBSERVED[0]).sum()),
        "events_from_2019_01_17": int((events.time >= OBSERVED[1]).sum()),
        "items_with_an_event_outside": int(events.item[outside].nunique()),
        "earliest_event": str(events.time.min()), "latest_event": str(events.time.max()),
        "events_by_user_type": counts(events.user.str.extract(r"^([A-Za-z]+)")[0]),
        "backdated_vendor_events_removed": int(events.activity.isin(BACKDATED).sum()),
        "consignment_items_with_zero_value": int(events[events.value == 0].item.isin(items.item[items.category == "Consignment"]).groupby(events.item).any().sum()),
        "items_kept": len(kept), "items_not_needing_goods": int((items.needs_receipt != "true").sum()),
        "items_created_outside_period": int((items.needs_receipt == "true").sum()) - len(kept),
        "kept_received": int(received.sum()), "kept_deleted_not_received": int((deleted & ~received).sum()),
        "kept_still_open_at_end": int((~received & ~deleted).sum()),
        "activities": counts(events.activity),
    }
