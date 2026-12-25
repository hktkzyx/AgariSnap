# /// script
# requires-python = ">=3.12"
# dependencies = ["mahjong==2.1.0"]
# ///
"""Recheck the public samples using a calculator independent of the PWA."""

import csv
from pathlib import Path

from mahjong.constants import EAST, SOUTH
from mahjong.hand_calculating.hand import HandCalculator
from mahjong.hand_calculating.hand_config import HandConfig

DATA = Path(__file__).resolve().parents[1] / "docs/experiments"


def payments(text):
    # The frozen rows have 14 non-red tiles, win at the right and an East indicator.
    if len(text) != 28:
        return None
    tiles = []
    for i in range(0, 28, 2):
        n, suit = text[i : i + 2]
        if n not in "123456789" or suit not in "mpsz":
            return None
        first = 36 * "mpsz".index(suit) + 4 * (int(n) - 1)
        copies = sum(first <= t < first + 4 for t in tiles)
        if copies >= 4 or (first == 108 and copies == 3):
            return None
        tiles.append(first + copies)
    result = HandCalculator().estimate_hand_value(
        tiles,
        tiles[-1],
        dora_indicators=[111],
        config=HandConfig(is_tsumo=True, player_wind=SOUTH, round_wind=EAST),
    )
    if result.error:
        return None
    return result.cost["main"], result.cost["additional"]


def main():
    with (DATA / "public-results.csv").open() as file:
        results = {r["id"]: r for r in csv.DictReader(file)}
    with (DATA / "public-hands.csv").open() as file:
        samples = list(csv.DictReader(file))
    assert len(samples) == len(results) == 125
    for hand in samples:
        ident = hand["id"]
        expected = int(hand["east_pay"]), int(hand["other_pay"])
        assert payments(hand["tiles"]) == expected, ident
        first = payments(results[ident]["prediction"])
        if first and first != expected:
            print(ident, "wrong payment", first, "expected", expected)
    print(len(samples), "independent payment checks passed")


if __name__ == "__main__":
    main()
