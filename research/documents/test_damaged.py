from damaged import check_kind, total_kind, without_null_text


def test_the_word_null_counts_as_left_out():
    reading = {"header": {"gross_amount": "null", "product": "Nullarbor tours"}, "rows": [{"sub_amount": "NULL ", "channel": "WPEC"}]}
    assert without_null_text(reading) == {"header": {"gross_amount": None, "product": "Nullarbor tours"}, "rows": [{"sub_amount": None, "channel": "WPEC"}]}
    assert without_null_text(None) is None


def test_which_total_was_read():
    assert [total_kind(x, 110.0) for x in (110.0, 100.0, 7.0, None)] == ["printed", "original", "other", "none"]
    assert [check_kind(x) for x in (None, 0, -10)] == ["cannot be known", "adds up", "noticed"]
