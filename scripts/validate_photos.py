# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.58.0", "pillow==13.0.0"]
# ///
"""Exercise the actual album, crop, correction and scoring UI on the frozen public set."""

import argparse
import csv
import json
import re
from collections import defaultdict
from difflib import SequenceMatcher
from hashlib import sha256
from io import BytesIO
from math import ceil
from pathlib import Path
from statistics import median
from time import monotonic, sleep
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import Error, sync_playwright

SAMPLES = Path(__file__).resolve().parents[1] / "docs/experiments/public-hands.csv"
URL = "http://127.0.0.1:8080/"


def crops(archive):
    with SAMPLES.open() as file:
        manifest = {r["sha256"]: r for r in csv.DictReader(file)}
    found = {}
    with ZipFile(archive) as z:
        for f in z.namelist():
            if not f.endswith(".jpg"):
                continue
            data = z.read(f)
            r = manifest.get(sha256(data).hexdigest())
            if r:
                box = tuple(int(r[s]) for s in ("left", "top", "right", "bottom"))
                out = BytesIO()
                with Image.open(BytesIO(data)) as photo:
                    photo.crop(box).save(out, "JPEG", quality=94)
                found[r["id"]] = (r, out.getvalue())
    if len(found) != len(manifest):
        raise ValueError("Missing samples. Use the original archive.")
    return [found[key] for key in sorted(found)]


def click(page, name):
    page.get_by_role("button", name=name, exact=True).click()


def enter(page, tiles):
    # Exercise separate button events for manual entry. No direct access to Vue state.
    for tile in tiles:
        page.locator(".editor > .palette").get_by_title(label(tile), exact=True).click()


def label(tile):
    n = int(tile[0])
    if tile[1] == "z":
        return "东南西北白发中"[n - 1]
    return "〇一二三四五六七八九"[n] + "万筒索"["mps".index(tile[1])]


def complete(page):
    page.locator(".rack-tiles button").last.click()
    click(page, "设为和牌张")
    click(page, "表指示牌")
    page.get_by_role("dialog").get_by_title("东", exact=True).click()
    click(page, "确定")
    click(page, "自摸")
    return [int(s.replace(",", "")) for s in page.locator(".payments b").all_text_contents()]


def repair_count(page, prediction, truth, expected):
    # Separate follow-up experiment. Keep matching runs and edit through the visible controls.
    buttons = page.locator(".rack-tiles button")
    blocks = SequenceMatcher(None, prediction, truth).get_matching_blocks()
    keep = {i for a, _, n in blocks for i in range(a, a + n)}
    present = {i for _, b, n in blocks for i in range(b, b + n)}
    for i in reversed(range(len(prediction))):
        if i not in keep:
            buttons.nth(i).click()
            click(page, "删除")
    for i, tile in enumerate(truth):
        if i not in present:
            if i < buttons.count():
                buttons.nth(i).click()
                click(page, "前插")
            enter(page, [tile])
        elif "flagged" in (buttons.nth(i).get_attribute("class") or ""):
            buttons.nth(i).click()
            enter(page, [tile])
    assert buttons.count() == 14 and not page.locator(".rack-tiles .flagged").count()
    assert complete(page) == expected


def measure(page, row, data, manual, result, recover=False):
    truth = re.findall(r"\d[mpsz]", row["tiles"])
    east, other = int(row["east_pay"]), int(row["other_pay"])
    expected = [-east, east + other * 2, -other, -other]
    click(page, "清空")
    start = monotonic()
    if manual:
        enter(page, truth)
        assert complete(page) == expected
        result["manual"] = round(monotonic() - start, 3)
        return
    with page.expect_response("**/api/recognize") as response:
        page.get_by_label("相册照片").set_input_files(
            {"name": "row.jpg", "mimeType": "image/jpeg", "buffer": data}
        )
        click(page, "上传裁图识别")
    res = response.value
    if res.status != 200:
        result["failure"] = str(res.status)
        return
    payload = res.json()
    tiles = payload["tiles"]
    result["model"] = payload["model_version"]
    if not tiles:
        result["failure"] = "empty"
        return
    page.locator(".rack-tiles button").first.wait_for()
    result["editable"] = round(monotonic() - start, 3)
    prediction = [t["candidates"][0]["tile"] for t in tiles]
    result["predicted"] = prediction
    result["correct"] = prediction == truth
    result["flags"] = [i + 1 for i, t in enumerate(tiles) if t["flags"]]
    if len(prediction) != len(truth):
        result["failure"] = "count"
        result["missed"] = True
        if recover:
            repair_count(page, prediction, truth, expected)
            result["recovered"] = True
        return
    errors = [i + 1 for i, p in enumerate(prediction) if p != truth[i]]
    result["missed"] = bool(set(errors) - set(result["flags"]))
    result["edits"] = len(errors)
    result["false_flags"] = len(set(result["flags"]) - set(errors))
    # Check every flagged tile, even if the first label happens to be correct.
    for i in sorted(set(errors + result["flags"])):
        page.locator(".rack-tiles button").nth(i - 1).click()
        enter(page, [truth[i - 1]])
    if complete(page) == expected:
        result["confirmed"] = round(monotonic() - start, 3)
    else:
        result["failure"] = "payment"


def report(results):
    groups = defaultdict(list)
    for r in results:
        groups[r["group"]].append(r)
    for group, rows in groups.items():
        n = len(rows)
        times = sorted(r.get("editable", float("inf")) for r in rows)
        confirmed = [r.get("confirmed", float("inf")) for r in rows]
        manual = [r.get("manual", float("inf")) for r in rows]
        print(
            group,
            n,
            "correct",
            sum(bool(r.get("correct")) for r in rows),
            "missed",
            sum(bool(r.get("missed")) for r in rows),
            "failures",
            sum("failure" in r for r in rows),
            "edits",
            sum(r.get("edits", 0) for r in rows),
            "false_flags",
            sum(r.get("false_flags", 0) for r in rows),
            "p95",
            times[ceil(0.95 * n) - 1],
            "confirmation",
            median(confirmed),
            "manual",
            median(manual),
        )


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--limit", type=int, default=125)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--recover-counts", action="store_true", help="Retest count errors only")
    args = parser.parse_args()
    samples = crops(args.archive)
    if args.recover_counts:
        with SAMPLES.with_name("public-results.csv").open() as file:
            ids = {r["id"] for r in csv.DictReader(file) if r["failure"] == "count"}
        samples = [(row, img) for row, img in samples if row["id"] in ids]
    with sync_playwright() as pw, args.report.open("w") as out:
        browser = pw.chromium.launch()
        page = browser.new_page(
            viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
        )
        page.set_default_timeout(10000)
        page.goto(URL.replace("8080", str(args.port)))
        results = []
        next_start = 0
        for idx, (row, data) in enumerate(samples[: args.limit]):
            result = {"id": row["id"], "group": row["group"]}
            for manual in (idx % 2 == 1, idx % 2 == 0):
                if not manual:
                    sleep(max(0, next_start - monotonic()))
                    next_start = monotonic() + 2.2
                try:
                    measure(page, row, data, manual, result, args.recover_counts)
                except (Error, AssertionError, ValueError, KeyError) as e:
                    result["failure"] = type(e).__name__
                    print(row["id"], str(e)[:180], flush=True)
                    page.reload()
            print(json.dumps(result), file=out, flush=True)
            results.append(result)
            if (idx + 1) % 25 == 0:
                print("Checked", idx + 1, flush=True)
        browser.close()
        if args.recover_counts:
            ok = sum("confirmed" in r or r.get("recovered", False) for r in results)
            print("Correct payments after count recovery", ok, "/", len(results))
            if not results or ok != len(results):
                raise SystemExit(1)
            return
        report(results)


if __name__ == "__main__":
    run()
