"""Makes the damaged copies described in PROTOCOL.md, with their own labels.

    uv run damage.py <ad-buy-form folder> <output folder>
"""
import json
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pypdfium2
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from data import load
from score import money

SCALE = 150 / 72
CONDITIONS = ["image", "blur", "tilt", "missing-page", "wrong-total"]


def pages_of(path):
    pdf = pypdfium2.PdfDocument(path)
    return [page.render(scale=SCALE).to_pil().convert("RGB") for page in pdf]


def cover(image, box, text):
    """Replaces what is printed in the box. Boxes are shares of the page."""
    _, x0, y0, x1, y1 = box
    w, h = image.size
    left, top, right, bottom = x0 * w - 2, y0 * h - 1, x1 * w + 2, y1 * h + 1
    draw = ImageDraw.Draw(image)
    draw.rectangle((left, top, right, bottom), fill="white")
    size = (bottom - top) * 0.8
    font = ImageFont.load_default(size)
    while font.getlength(text) > right - left and size > 6:
        size -= 0.5
        font = ImageFont.load_default(size)
    draw.text((left + 2, top), text, fill="black", font=font)


def raised(text):
    return f"${money(text) * 1.1:,.2f}"


def make(condition, images, doc):
    """The changed pages and the labels that are true for them."""
    header, rows = doc["header"], doc["rows"]
    if condition == "blur":
        images = [i.filter(ImageFilter.GaussianBlur(1.5)) for i in images]
    elif condition == "tilt":
        images = [i.rotate(3, resample=Image.Resampling.BICUBIC, expand=True, fillcolor="white") for i in images]
    elif condition == "missing-page":
        last = len(images) - 1
        images = images[:-1]
        header = {f: kept for f, places in header.items() if (kept := [p for p in places if p[1][0] < last])}
        # A row that continues on the missing page keeps the fields that are still there.
        rows = [kept for row in rows if (kept := {f: p for f, p in row.items() if p[1][0] < last})]
    elif condition == "wrong-total":
        header = header | {"gross_amount": [(raised(text), box) for text, box in header["gross_amount"]]}
        images = [i.copy() for i in images]
        for text, box in header["gross_amount"]:
            cover(images[box[0]], box, text)
    return images, {"header": header, "rows": rows}


def choose(docs, pages, n=40):
    usable = sorted(name for name, doc in docs.items() if pages[name] > 1 and any(money(t) for t, _ in doc["header"].get("gross_amount", [])))
    return random.Random(4).sample(usable, n)


def copies(name, doc, root, out):
    originals, labels = pages_of(root / "main/pdfs" / name), {}
    for condition in CONDITIONS:
        images, labels[condition] = make(condition, originals, doc)
        images[0].save(out / condition / name, save_all=True, append_images=images[1:], resolution=150, quality=30 if condition == "blur" else 85)
    return labels


if __name__ == "__main__":
    root, out = map(Path, sys.argv[1:])
    docs = load(root, ("test",))
    pages = {name: len(pypdfium2.PdfDocument(root / "main/pdfs" / name)) for name in docs}
    chosen = choose(docs, pages)
    for condition in CONDITIONS:
        (out / condition).mkdir(parents=True, exist_ok=True)
    n = len(chosen)
    with ProcessPoolExecutor(5) as pool:
        made = dict(zip(chosen, pool.map(copies, chosen, [docs[c] for c in chosen], [root] * n, [out] * n)))
    (out / "labels.json").write_text(json.dumps({c: {name: made[name][c] for name in chosen} for c in CONDITIONS}), "utf-8")
    (out / "names.json").write_text(json.dumps(chosen), "utf-8")
    print(n, "documents,", sum(pages[c] for c in chosen), "pages")
