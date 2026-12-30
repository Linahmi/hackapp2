"""Loads the VRDU ad-buy forms. The dataset stays outside the repository."""
import gzip
import json
from pathlib import Path

HEADER = ["advertiser", "agency", "contract_num", "flight_from", "flight_to", "gross_amount", "product", "property", "tv_address"]
ROW = ["channel", "program_desc", "program_start_date", "program_end_date", "sub_amount"]
SPLIT = "few_shot-splits/DeepForm-unk_template-train_200-test_159-valid_100-SD_0.json"


def load(root, parts=("train",)):
    """name -> {"text", "header": {field: [(text, box)]}, "rows": [{field: (text, box)}]}. A box starts with its page."""
    root = Path(root)
    split = json.loads((root / SPLIT).read_text("utf-8"))
    names = [n for part in parts for n in split[part]]
    wanted, found = set(names), {}
    with gzip.open(root / "main/dataset.jsonl.gz", "rt", encoding="utf-8") as lines:
        for line in lines:
            doc = json.loads(line)
            if doc["filename"] not in wanted:
                continue
            header, rows = {}, []
            for name, places in doc["annotations"]:
                if isinstance(name, str):
                    header[name] = [(text, box) for text, box, _ in places]
                else:
                    rows.append({field: (text, box) for field, (text, box, _) in zip(name, places[0], strict=True)})
            found[doc["filename"]] = {"text": doc["ocr"]["text"], "header": header, "rows": rows}
    return {name: found[name] for name in names}
