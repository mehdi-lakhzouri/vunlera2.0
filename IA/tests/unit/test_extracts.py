"""Which parts of a long text are kept."""

import pytest

from app.modules.scans.extracts import differences, extract, positions


def test_a_short_text_is_whole():
    assert extract("abc", [1], 3) == "abc"


def test_the_parts_share_the_room():
    text = "".join(f"{n:05}" for n in range(2_000))
    for points in ([], [5_000], [5_000, 9_990], [10, 20, 30], [10_000]):
        told = extract(text, points, 1_000)
        parts = [part for part in told.split("\n") if "left out" not in part]
        assert parts[0].startswith("0000000001")
        assert all(part in text for part in parts)
        assert 900 < sum(map(len, parts)) <= 1_000
        assert all(any(text[p : p + 5] in part for part in parts) for p in points)


def test_it_says_how_much_is_left_out():
    told = extract("a" * 5_000 + "HERE" + "b" * 5_000, [5_000], 1_000)
    beginning, first, middle, second = told.split("\n")[:4]
    assert "HERE" in middle
    left_out = [int(line.split()[1].replace(",", "")) for line in (first, second)]
    assert len(beginning) + len(middle) + sum(left_out) == 10_004


def test_two_close_parts_are_one():
    told = extract("a" * 1_000, [110], 200)
    assert told.count("left out") == 1


@pytest.mark.parametrize(
    ("text", "other", "where"),
    [
        ("same", "same", []),
        ("one", None, []),
        ("one", "", []),
        ("a 42 rows b", "a 0 rows b", [2, 4]),
        ("a b", "a more b", [2, 2]),
        ("a more b", "a b", [2, 7]),
        ("aaa", "aaaaa", [3, 3]),
        ("x", "y", [0, 1]),
    ],
)
def test_where_two_texts_differ(text, other, where):
    assert differences(text, other) == where


def test_where_something_is_first():
    assert positions("a b a", ["b", "a", "c", "", None]) == [2, 0]
