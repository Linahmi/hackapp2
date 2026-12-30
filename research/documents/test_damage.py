from PIL import Image

from damage import CONDITIONS, choose, make
from rules import read


def doc():
    row = lambda page: {"sub_amount": ("$50.00", [page, 0.1, 0.1, 0.2, 0.15])}
    return {"header": {"gross_amount": [("$100.00\n", [1, 0.5, 0.5, 0.7, 0.55])], "agency": [("A", [0, 0, 0, 1, 1]), ("A", [1, 0, 0, 1, 1])]}, "rows": [row(0), row(1)]}


def pages():
    return [Image.new("RGB", (400, 500), "gray") for _ in range(2)]


def test_missing_page_loses_its_labels_only():
    images, labels = make("missing-page", pages(), doc())
    assert len(images) == 1 and "gross_amount" not in labels["header"]
    assert len(labels["header"]["agency"]) == 1 and len(labels["rows"]) == 1


def test_wrong_total_changes_page_and_label_but_not_the_original():
    originals, original = pages(), doc()
    images, labels = make("wrong-total", originals, original)
    assert labels["header"]["gross_amount"][0][0] == "$110.00" and labels["rows"] == original["rows"]
    assert images[1].tobytes() != originals[1].tobytes() and images[0].tobytes() == originals[0].tobytes()
    assert original["header"]["gross_amount"][0][0] == "$100.00\n"


def test_other_copies_keep_all_labels():
    for condition in {*CONDITIONS} - {"missing-page", "wrong-total"}:
        assert make(condition, pages(), doc())[1] == doc()


def test_choice_is_repeatable_and_needs_a_total():
    docs = {str(i): doc() for i in range(50)} | {"none": {"header": {}, "rows": []}}
    chosen = choose(docs, dict.fromkeys(docs, 2))
    assert chosen == choose(docs, dict.fromkeys(docs, 2)) and len(set(chosen)) == 40 and "none" not in chosen


def test_rules_read_a_simple_order():
    text = "Contract / Revision\n372446 / 1\nAdvertiser\nHouse Majority Pac\nContract Dates 09/17/12 - 10/01/12\nN 1 13 09/18/12 09/24/12 M-F 10p News\nNM\n4\n$900.00\nTotals\n$900.00\n"
    reading = read(text)
    assert reading["header"]["contract_num"] == "372446" and reading["header"]["flight_to"] == "10/01/12"
    assert reading["header"]["advertiser"] == "House Majority Pac"
    assert reading["rows"][0]["program_desc"] == "M-F 10p News"
