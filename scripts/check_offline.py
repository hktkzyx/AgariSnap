# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.58.0"]
# ///
"""Run offline scoring, table recovery and camera/error checks with real browser storage."""

import argparse
import json
from base64 import b64decode
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep

from playwright.sync_api import expect, sync_playwright


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def click(page, name):
    button(page, name).click()


def wait_for_controller(page):
    # Playwright's string-based wait_for_function uses eval, blocked by Caddy's CSP.
    deadline = monotonic() + 15
    while not page.evaluate("!!navigator.serviceWorker.controller"):
        if monotonic() >= deadline:
            raise AssertionError("Service worker did not take control")
        sleep(0.1)


def score_hand(page, *, shared=False):
    for name in [
        "二万",
        "三万",
        "四万",
        "四筒",
        "五筒",
        "六筒",
        "八筒",
        "八筒",
        "三索",
        "四索",
        "五索",
        "六索",
        "七索",
        "八索",
    ]:
        page.locator(".editor > .palette").get_by_title(name, exact=True).click()
    click(page, "第1张二万")
    click(page, "设为和牌张")
    if shared:
        return
    click(page, "表指示牌")
    page.get_by_role("dialog").get_by_title("东", exact=True).click()
    click(page, "确定")
    click(page, "荣和")


def check_no_yaku(page, *, table=False):
    click(page, "第3张四万")
    click(page, "一万")
    expect(page.locator(".conditions summary")).to_have_text("桌规")
    expect(page.locator(".conditions details select")).to_have_count(0)
    toggle = page.locator(".conditions").get_by_label("允许无役", exact=True)
    if table:
        expect(toggle).to_have_count(0)
    else:
        expect(page.locator(".prompt")).to_contain_text("允许无役")
        page.locator(".prompt").click()
        expect(toggle).not_to_be_checked()
        toggle.check()
        expect(page.locator(".points strong")).to_have_text("500")
        toggle.uncheck()
        expect(page.locator(".prompt")).to_contain_text("允许无役")
        toggle.check()
    expect(page.locator(".points strong")).to_have_text("500")
    expect(page.locator(".points span")).to_have_text("0 番 30 符")
    expect(page.locator(".yaku")).to_have_text("无役")


def check_guide(page):
    click(page, "日麻速查")
    dialog = page.get_by_role("dialog")
    dialog.get_by_label("搜索役种").fill("一发")
    expect(dialog.locator("dt")).to_have_text("一发")
    click(dialog, "如何算符")
    expect(dialog).to_contain_text("进到 40 符")
    click(dialog, "分数速查表")
    expect(dialog.locator("td.here")).to_have_text("2000")
    row = dialog.locator(".scores tbody tr").nth(2)
    expect(row.locator("td").last).to_have_text("7700")
    dialog.get_by_label("切上满贯（仅速查）").check()
    expect(row.locator("td").last).to_have_text("8000")
    click(dialog, "自摸")
    expect(row.locator("td").nth(1).locator("span")).to_have_text(["500", "1000"])
    click(dialog, "庄家")
    expect(row.locator("td").nth(1)).to_have_text("1000")
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth")
    click(dialog, "关闭")
    expect(page.locator(".points strong")).to_have_text("2,000")


def check_quick_input(page):
    dialog = page.get_by_role("dialog")
    click(page, "清空")
    click(page, "试用示例")
    ippatsu = page.get_by_role("checkbox", name="一发")
    expect(ippatsu).to_have_count(0)
    click(page, "立直")
    ippatsu.check()
    click(page, "双立直")
    expect(ippatsu).to_be_checked()
    click(page, "未立直")
    expect(ippatsu).to_have_count(0)
    click(page, "立直")
    expect(ippatsu).not_to_be_checked()
    click(page, "未立直")
    click(page, "抢杠")
    expect(page.locator(".yaku")).to_contain_text("抢杠")
    click(page, "抢杠")
    expect(page.locator(".yaku")).not_to_contain_text("抢杠")
    expect(page.locator(".points strong")).to_have_text("2,000")
    click(page, "抢杠")
    click(page, "自摸")
    expect(button(page, "抢杠")).to_have_count(0)
    expect(button(page, "地和")).to_be_visible()
    expect(button(page, "岭上开花")).to_have_count(0)
    click(page, "第14张八索")
    click(page, "设为和牌张")
    click(page, "第4张四筒")
    click(page, "转为吃碰杠")
    expect(button(dialog, "从手牌吃四筒五筒六筒")).to_have_attribute("aria-pressed", "true")
    click(dialog, "确定")
    expect(page.locator(".rack-tiles button")).to_have_count(11)
    expect(page.locator(".rack-tiles .won")).to_have_attribute("aria-label", "第11张八索")
    expect(button(page, "立直")).to_be_disabled()
    expect(button(page, "地和")).to_have_count(0)
    page.locator("#melds .wrap button").click()
    click(dialog, "放回手牌")
    expect(page.locator(".rack-tiles button")).to_have_count(14)
    click(page, "清空")
    click(page, "＋ 添加吃碰杠")
    click(dialog, "碰")
    dialog.get_by_title("赤五筒").click()
    expect(dialog.locator(".meld .tile")).to_have_count(3)
    expect(button(dialog, "确定")).to_be_disabled()
    dialog.get_by_label("包牌").uncheck()
    click(dialog, "确定")
    page.locator("#melds .wrap button").click()
    click(dialog, "加杠")
    expect(dialog.locator(".meld .tile")).to_have_count(4)
    click(dialog, "确定")
    click(page, "自摸")
    expect(button(page, "岭上开花")).to_be_visible()
    if not page.locator(".conditions details").evaluate("el => el.open"):
        page.locator(".conditions summary").click()
    page.locator(".conditions").get_by_label("包牌").check()
    expect(page.locator(".prompt")).to_contain_text("补选第 1 组的来源")
    click(page, "清空")
    click(page, "试用示例")
    for name in ["第12张六索", "第13张七索", "第14张八索"]:
        click(page, name)
        click(page, "中")
    click(page, "＋ 添加吃碰杠")
    click(dialog, "从手牌碰中中中")
    expect(button(dialog, "确定")).to_be_disabled()
    dialog.get_by_label("副露来源").select_option(label="对家")
    click(dialog, "确定")
    expect(page.locator(".rack-tiles button")).to_have_count(11)
    expect(page.locator(".yaku")).to_contain_text("役牌 中")
    print("offline rack conversions, pao, one-tap pon/kan and contextual yaku OK")


def check_loop(page):
    click(page, "换人或调座")
    dialog = page.get_by_role("dialog")
    click(dialog, "全庄")
    expect(dialog).to_contain_text("北四局")
    click(dialog, "无限循环")
    click(dialog, "WRC")
    expect(dialog.get_by_label("起始分")).to_have_value("30000")
    click(dialog, "M 联赛")
    expect(dialog.get_by_label("第4名顺位马")).to_have_value("-30")
    click(dialog, "雀魂")
    expect(dialog.get_by_label("返点")).to_have_value("25000")
    expect(dialog.get_by_label("头名奖励")).to_have_value("0")
    dialog.get_by_label("第1名顺位马").fill("12")
    expect(dialog).to_contain_text("自定义")
    click(dialog, "雀魂")
    dialog.get_by_text("算分规则", exact=True).click()
    dialog.get_by_label("包牌").uncheck()
    click(dialog, "开始牌局")
    expect(page.locator(".board")).to_contain_text("无限循环")
    click(page, "玩家二和牌")
    click(page, "＋ 添加吃碰杠")
    click(dialog, "明杠")
    dialog.get_by_title("五万", exact=True).click()
    expect(dialog.locator(".meld .tile")).to_have_count(4)
    expect(dialog.get_by_label("包牌")).to_have_count(0)
    click(dialog, "确定")
    click(page, "返回牌桌")
    for _ in range(16):
        click(page, "流局")
        click(dialog, "荒牌流局")
        click(dialog, "确认入账")
    expect(page.locator(".board h2")).to_have_text("第 2 圈 · 东一局")
    page.reload()
    expect(page.locator(".board h2")).to_have_text("第 2 圈 · 东一局")
    click(page, "终局结算")
    expect(dialog.locator("h2")).to_have_text("终局结算")
    click(dialog, "确认入账")
    expect(page.locator(".ranks strong")).to_have_text(["+15 PT", "+5 PT", "-5 PT", "-15 PT"])
    expect(page.locator(".record")).to_have_count(16)
    expect(page.locator(".record b").first).to_contain_text("北四局 · 15 本场 · 荒牌流局")
    click(page, "原班再来一场")
    click(page, "终局结算")
    click(dialog, "确认入账")
    expect(page.locator(".history")).to_contain_text("本场没有逐局记录")
    expect(page.locator(".record")).to_have_count(0)
    click(page, "更正结算")
    click(dialog, "确认入账")
    expect(page.locator(".board h2")).to_have_text("东一局")
    print("presets, custom PT, fixed pao setting, round wrap, reload and manual end OK")


def check_table(page, url):
    click(page, "‹ 返回")
    expect(button(page, "开始牌局")).to_be_visible()
    page.get_by_text("算分规则", exact=True).click()
    toggle = page.get_by_label("允许无役", exact=True)
    expect(toggle).not_to_be_checked()
    toggle.check()
    click(page, "开始牌局")
    expect(page.locator(".board details")).to_contain_text("允许无役")
    stale = page.context.new_page()
    stale.goto(url + "#table")
    click(stale, "玩家三立直")
    click(stale, "立直")
    expect(button(stale, "确认入账")).to_be_visible()
    click(page, "玩家二和牌")
    score_hand(page)
    click(page, "玩家三")
    expect(page.locator(".points strong")).to_have_text("2,000")
    click(page, "核对入账")
    expect(page.get_by_role("dialog")).to_contain_text("东二局")
    button(page, "确认入账").evaluate("el => {el.click(); el.click()}")
    expect(page.locator(".record")).to_have_count(1)
    expect(page.locator("article strong")).to_have_text(["25,000", "27,000", "23,000", "25,000"])
    click(stale, "确认入账")
    expect(stale.get_by_role("alert")).to_contain_text("其他页面已更新牌局")
    stale.close()
    click(page, "玩家三和牌")
    score_hand(page)
    click(page, "玩家四")
    click(page, "＋ 另一家荣和")
    click(page.get_by_role("dialog"), "玩家一")
    score_hand(page, shared=True)
    check_no_yaku(page, table=True)
    click(page, "核对入账")
    click(page, "确认入账")
    expect(page.locator(".record")).to_have_count(2)
    page.reload()
    expect(page.locator("article strong")).to_have_text(["25,500", "27,000", "25,000", "22,500"])
    expect(page.locator(".board details")).to_contain_text("允许无役")
    click(page, "撤销上一笔")
    click(page, "确认入账")
    expect(page.locator("article strong")).to_have_text(["25,000", "27,000", "23,000", "25,000"])
    click(page, "玩家一立直")
    click(page, "立直")
    click(page, "确认入账")
    expect(page.locator(".record")).to_have_count(2)
    click(page, "玩家一和牌")
    expect(page.get_by_role("checkbox", name="一发")).to_be_visible()
    click(page, "返回牌桌")
    click(page, "流局")
    click(page, "荒牌流局")
    click(page, "确认入账")
    expect(page.locator(".record")).to_have_count(3)
    context = page.context
    page.close()
    page = context.new_page()
    page.goto(url + "#table")
    expect(page.locator("article strong")).to_have_text(["27,000", "26,000", "22,000", "24,000"])
    expect(page.locator(".board h2")).to_have_text("东三局")
    with page.expect_download() as info:
        click(page, "导出")
    backup = info.value.path()
    click(page, "撤销上一笔")
    click(page, "确认入账")
    expect(page.locator(".record")).to_have_count(2)
    page.get_by_label("导入备份").set_input_files(
        {"name": "bad.json", "mimeType": "application/json", "buffer": b'{"version":2}'}
    )
    expect(page.get_by_role("alert")).to_contain_text("原牌局已保留")
    expect(page.locator(".record")).to_have_count(2)
    page.get_by_label("导入备份").set_input_files(backup)
    page.get_by_label("用备份覆盖以上冲突记录").check()
    click(page, "确认导入")
    expect(page.locator(".record")).to_have_count(3)
    for n in range(6):
        click(page, "流局")
        click(page, "荒牌流局")
        click(page, "确认入账")
        expect(page.locator(".record")).to_have_count(4 + n)
    expect(page.locator(".board h2")).to_have_text("西一局")
    click(page, "提前终局")
    click(page, "确认入账")
    expect(page.locator(".ranks strong")).to_have_text(["+38 PT", "+6 PT", "-16 PT", "-28 PT"])
    page.reload()
    expect(page.locator(".ranks strong")).to_have_text(["+38 PT", "+6 PT", "-16 PT", "-28 PT"])
    expect(page.locator(".ranks")).to_contain_text("剩余 1 根供托已归 玩家一")
    expect(page.locator(".record")).to_have_count(9)
    print("offline full hanchan, undo, double tap, bad/good import, PT and recovery OK")
    check_loop(page)


def check_game_deletion(page):
    """Use the three offline test games: empty, current with riichi, and settled."""
    cards = page.locator(".game-card")
    cards.last.click()
    click(page, "删除")
    dialog = page.get_by_role("dialog", name="删除本场")
    expect(dialog).to_contain_text("大川")
    expect(dialog).to_contain_text("无法撤销")
    click(dialog, "取消")
    expect(page.locator(".ranks strong").first).to_have_text("+37 PT")

    stale = page.context.new_page()
    stale.goto(page.url)
    stale.locator(".game-card").nth(1).click()
    click(stale, "删除")
    click(page, "删除")
    click(dialog, "确认删除")
    expect(cards).to_have_count(2)
    click(stale, "确认删除")
    expect(stale.get_by_role("alert")).to_contain_text("其他页面已更新牌局")
    stale.close()

    page.reload()
    expect(cards).to_have_count(2)
    click(page, "战绩")
    expect(page.locator(".empty")).to_contain_text("暂无符合条件")
    click(page, "本桌")
    expect(page.locator("article strong").first).to_have_text("24,000")
    click(page, "历史")
    cards.last.click()
    click(page, "删除")
    click(dialog, "确认删除")
    expect(cards).to_have_count(1)
    page.reload()
    with page.expect_download() as info:
        click(page, "全库备份")
    remaining = json.loads(info.value.path().read_text())
    assert remaining["currentId"] is None and len(remaining["people"]) == 4
    assert len(remaining["games"]) == 1 and not remaining["games"][0]["book"]["entries"]
    click(page, "本桌")
    expect(button(page, "开始牌局")).to_be_visible()
    click(page, "历史")
    cards.first.click()
    click(page, "作废")
    click(page, "确认作废")
    expect(button(page, "恢复记录")).to_be_visible()
    click(page, "删除")
    click(dialog, "确认删除")
    expect(page.locator(".empty")).to_contain_text("开桌后会自动保存")
    page.reload()
    expect(page.locator(".empty")).to_contain_text("开桌后会自动保存")
    print("offline deletion, cancellation, stale tab, stats and backup OK")


def check_records(browser, url):
    """Isolate real IndexedDB upgrades, backups, and the new UI from any existing data."""
    errors = []

    def phone(width=390):
        context = browser.new_context(
            viewport={"width": width, "height": 720}, is_mobile=True, has_touch=True
        )
        context.set_default_timeout(5000)
        context.on("weberror", lambda e: errors.append(str(e.error)))
        return context.new_page()

    def fit(page):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors

    page = phone()
    page.goto(url)
    wait_for_controller(page)
    expect(page.locator("nav button")).to_have_text(["本桌", "历史", "牌友", "战绩"])
    page.context.set_offline(True)
    names = ["阿岚", "大川", "小满", "小林"]
    for i, name in enumerate(names, start=1):
        page.get_by_label(f"玩家{i}", exact=True).fill(name)
        page.get_by_label(f"座位{i}牌友").select_option(label="＋ 存为新牌友")
    click(page, "无限循环")
    click(page, "开始牌局")
    click(page, "大川和牌")
    score_hand(page)
    click(page, "小满")
    click(page, "核对入账")
    click(page, "确认入账")
    click(page, "终局结算")
    click(page, "确认入账")
    expect(page.locator(".ranks strong").first).to_have_text("+37 PT")
    with page.expect_download() as info:
        click(page, "导出")
    legacy = json.loads(info.value.path().read_text())
    click(page, "原班再来一场")
    expect(page.locator("article strong")).to_have_text(["25,000"] * 4)
    click(page, "阿岚立直")
    click(page, "立直")
    click(page, "确认入账")
    click(page, "新开一桌")
    click(page, "暂停本桌并新开")
    expect(page.locator(".record")).to_have_count(0)
    page.reload()
    click(page, "历史")
    cards = page.locator(".game-card")
    expect(cards).to_have_count(3)
    expect(cards.nth(1)).to_contain_text("已暂停")
    fit(page)
    cards.nth(1).click()
    click(page, "继续本场")
    click(page, "暂停本桌并继续")
    expect(page.locator("article strong").first).to_have_text("24,000")
    click(page, "牌友")
    expect(page.locator(".person")).to_have_count(4)
    click(page, "编辑大川")
    page.get_by_label("称呼").fill("大川改名")
    click(page, "保存")
    click(page, "大川改名")
    expect(page.locator(".metrics button").first).to_contain_text("100.0%")
    click(page, "近 30 天")
    page.evaluate("window.scrollTo(0,200)")
    before = page.evaluate("scrollY")
    click(page, "单手算分")
    click(page, "试用示例")
    expect(page.locator(".points strong")).to_have_text("2,000")
    page.go_back()
    expect(button(page, "近 30 天")).to_have_attribute("aria-pressed", "true")
    page.wait_for_function("y => scrollY === y", arg=before)
    page.locator(".metrics button").first.click()
    expect(page.get_by_role("dialog")).to_contain_text("大川 荣和")
    click(page, "关闭")
    click(page, "历史")
    expect(cards.last).to_contain_text("大川")
    expect(cards.last).not_to_contain_text("改名")
    with page.expect_download() as info:
        click(page, "全库备份")
    archive = info.value.path()
    data = json.loads(archive.read_text())
    assert len(data["games"]) == 3 and len(data["people"]) == 4
    assert "request_id" not in archive.read_text()
    other = phone(320)
    other.goto(url)
    for _ in range(2):
        click(other, "历史")
        other.get_by_label("导入备份").set_input_files(archive)
        click(other, "确认导入")
        expect(other.get_by_role("dialog")).to_have_count(0)
        expect(other.locator(".game-card")).to_have_count(3)
    fit(other)
    other.reload()
    click(other, "本桌")
    expect(other.locator("article strong").first).to_have_text("24,000")
    click(other, "历史")
    other.locator(".game-card").last.click()
    expect(other.locator(".record b")).to_have_text("东一局 · 0 本场 · 大川 荣和 · 小满放铳")
    click(other, "更正结算")
    click(other, "确认入账")
    expect(button(other, "终局结算")).to_be_visible()
    click(other, "战绩")
    expect(other.locator(".empty")).to_contain_text("暂无符合条件")
    click(other, "本桌")
    click(other, "终局结算")
    click(other, "确认入账")
    click(other, "查看今日合计　›")
    expect(other.locator(".result-row")).to_have_count(4)
    other.locator(".result-row").first.click()
    expect(other.locator(".stat-hero")).to_contain_text("大川改名")
    fit(other)
    other.context.close()
    check_game_deletion(page)
    fit(page)
    page.context.close()

    install_old = """book => new Promise((resolve,reject)=>{
      const open=indexedDB.open('agarisnap',1)
      open.onupgradeneeded=()=>open.result.createObjectStore('tables')
      open.onerror=()=>reject(open.error)
      open.onsuccess=()=>{
        const db=open.result, tx=db.transaction('tables','readwrite')
        tx.objectStore('tables').put({book,revision:'old'},'active')
        tx.oncomplete=()=>{db.close();resolve()}
        tx.onabort=()=>reject(tx.error)
      }
    })"""
    broken = phone()
    broken.goto(url + "mark.svg")
    invalid = {**legacy, "entries": [{"id": "1", "type": "undo"}]}
    broken.evaluate(install_old, invalid)
    broken.goto(url)
    expect(broken.get_by_role("alert")).to_contain_text("原数据未改动")
    original = broken.evaluate("""() => new Promise((resolve,reject)=>{
      const open=indexedDB.open('agarisnap',1)
      open.onerror=()=>reject(open.error)
      open.onsuccess=()=>{
        const db=open.result
        const old=db.transaction('tables').objectStore('tables').get('active')
        old.onsuccess=()=>{db.close();resolve(old.result.book)}
      }
    })""")
    assert original == invalid
    broken.context.close()

    migrated = phone()
    migrated.goto(url + "mark.svg")
    migrated.evaluate(install_old, legacy)
    migrated.goto(url)
    expect(migrated.locator(".ranks strong").first).to_have_text("+37 PT")
    click(migrated, "历史")
    expect(migrated.locator(".game-card")).to_have_count(1)
    migrated.locator(".game-card").click()
    click(migrated, "日期与牌友")
    migrated.get_by_label("开桌日期").fill("2025-08-03")
    migrated.get_by_label("座位2牌友").select_option(label="＋ 存为新牌友")
    click(migrated, "保存")
    expect(migrated.locator(".board")).to_contain_text("2025-08-03")
    click(migrated, "作废")
    click(migrated, "确认作废")
    expect(migrated.locator(".badge")).to_have_text("已作废")
    click(migrated, "恢复记录")
    click(migrated, "确认恢复")
    click(migrated, "牌友")
    click(migrated, "大川")
    expect(migrated.locator(".stat-hero")).to_contain_text("+37")
    fit(migrated)
    migrated.context.close()
    print("multi-game archive, roster, trial return, PT, migration and repeat restore OK")


def check_browser(browser, url, width):
    context = browser.new_context(
        viewport={"width": width, "height": 820},
        is_mobile=width < 600,
        has_touch=width < 600,
    )
    context.set_default_timeout(5000)
    try:
        errors = []
        context.on("weberror", lambda error: errors.append(str(error.error)))
        page = context.new_page()
        page.goto(url)
        click(page, "单手算分")
        expect(page.locator(".palette .tile")).to_have_count(37)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(page.locator(".status")).to_have_text("离线已就绪", timeout=15000)
        wait_for_controller(page)
        context.set_offline(True)
        page.close()
        page = context.new_page()
        page.goto(url)
        click(page, "单手算分")
        score_hand(page)
        button(page, "西家").last.click()
        expect(page.locator(".points strong")).to_have_text("2,000")
        check_guide(page)
        click(page, "第2张三万")
        click(page, "设为和牌张")
        expect(page.locator(".points strong")).to_have_text("1,300")
        expect(page.locator(".rack-tiles button")).to_have_count(14)
        check_no_yaku(page)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        click(page, "自摸")
        expect(page.locator(".yaku")).to_have_text("门清自摸 1")
        click(page, "完成，下一手")
        expect(page.locator(".conditions").get_by_label("允许无役", exact=True)).to_be_checked()
        assert page.evaluate("fetch('/api/health').then(() => false, () => true)")
        if width == 390:
            check_quick_input(page)
            check_table(page, url)
        assert not errors, errors
        print(f"{width}px offline cold start and scoring OK")
    finally:
        context.close()


def check_landscape(browser, url):
    context = browser.new_context(
        viewport={"width": 844, "height": 390}, is_mobile=True, has_touch=True
    )
    context.set_default_timeout(5000)
    page = context.new_page()
    page.goto(url)
    click(page, "单手算分")
    # A phone can deliver a portrait stream even when landscape was requested.
    # The red margins should stay outside the viewfinder and the captured frame.
    page.evaluate("""() => {
        window.locks = []
        screen.orientation.lock = async mode => window.locks.push(mode)
        screen.orientation.unlock = () => window.locks.push('unlock')
        navigator.mediaDevices.getUserMedia = async opts => {
            window.constraints = opts.video
            const c = window.fixture = document.createElement('canvas')
            c.width = 720
            c.height = 1280
            const g = c.getContext('2d')
            g.fillStyle = 'red'
            g.fillRect(0,0,720,1280)
            g.fillStyle = 'lime'
            g.fillRect(0,430,720,420)
            const stream = c.captureStream(10)
            window.track = stream.getVideoTracks()[0]
            window.track.requestFrame()
            return stream
        }
    }""")
    try:
        click(page, "拍照识别")
        expect(button(page, "拍摄")).to_be_enabled()
        assert page.evaluate("locks.join()") == "landscape"
        assert page.evaluate("constraints.aspectRatio.ideal") == 16 / 9
        expect(button(page, "拍摄")).to_be_in_viewport(ratio=1)
        assert page.locator("video").evaluate(
            "v => Math.abs(v.clientWidth/v.clientHeight-16/9)<.01"
        )
        click(page, "拍摄")
        canvas = page.locator("canvas")
        expect(canvas).to_be_visible()
        assert canvas.evaluate("c => [c.width,c.height]") == [720, 405]
        assert canvas.evaluate("c => c.getContext('2d').getImageData(4,4,1,1).data[1]") > 240
        assert page.evaluate("track.readyState") == "ended"
        assert page.evaluate("locks.join()") == "landscape,unlock"
        expect(page.locator(":fullscreen")).to_have_count(0)
        click(page, "关闭")
        click(page, "拍照识别")
        expect(button(page, "拍摄")).to_be_enabled()
        click(page, "关闭")
        assert page.evaluate("track.readyState") == "ended"
        assert page.evaluate("locks.join()") == "landscape,unlock,landscape,unlock"
        expect(page.locator(":fullscreen")).to_have_count(0)
        page.set_viewport_size({"width": 390, "height": 844})
        page.evaluate("screen.orientation.lock = undefined")
        click(page, "拍照识别")
        expect(button(page, "拍摄")).to_be_enabled()
        assert page.locator("video").evaluate(
            "v => Math.abs(v.clientWidth/v.clientHeight-16/9)<.01"
        )
        click(page, "拍摄")
        expect(canvas).to_be_visible()
        assert canvas.evaluate("c => [c.width,c.height]") == [720, 405]
        print("landscape lock, portrait fallback, centered frame, shutter and cancel cleanup OK")
    finally:
        context.close()


def check_feedback(page, upload, *, pages=False):
    dialog = page.get_by_role("dialog")
    status = page.locator(".feedback > small")

    def enable(on):
        click(page, "纠错收集 · " + ("关闭" if on else "已开启"))
        toggle = dialog.get_by_label("自动收集纠错样本")
        toggle.set_checked(on)
        click(dialog, "完成")

    def review(loser=None, shared=False, *, decision="候选七筒"):
        upload()
        click(page, "第9张八筒")
        click(page, decision)
        click(page, "＋ 补和牌张")
        click(page, "八筒")
        if not shared:
            click(page, "表指示牌")
            dialog.get_by_title("六筒").click()
            click(page, "确定")
            if loser:
                click(page, "荣和")
                click(page, loser)
            else:
                click(page, "自摸")
        expect(page.locator(".points strong")).to_be_visible()

    expect(status).to_have_text("不额外提交纠错样本" if pages else "识别后不留图")
    review()
    click(page, "完成，下一手")
    enable(True)
    review(decision="候选八筒")
    click(page, "移除照片")
    click(page, "完成，下一手")
    # Neither opening a flagged tile nor reselecting an unflagged tile is a confirmation.
    review(decision="取消")
    click(page, "完成，下一手")
    page.evaluate("window.mode='clean'")
    review(decision="候选八筒")
    click(page, "完成，下一手")
    page.evaluate("window.mode='ok'")
    review(decision="候选八筒")
    expect(page.locator(".rack-tiles .flagged")).to_have_count(0)
    expect(button(page, "第9张八筒")).to_be_visible()
    assert page.evaluate("feedback.length") == 0
    click(page, "完成，下一手")
    expect(status).to_have_text("识别反馈已保存")
    [confirmed] = page.evaluate("feedback")
    assert confirmed["jpeg"] and confirmed["customHeader"] is (not pages)
    confirmation = [{"kind": "confirm", "index": 8, "tile": "8p"}]
    assert confirmed["sample"]["edits"] == confirmation
    assert confirmed["sample"]["tiles"][8]["flags"] == ["disagreement"]

    review()
    page.context.set_offline(True)
    expect(page.locator(".status")).to_contain_text("离线")
    click(page, "完成，下一手")
    expect(status).to_have_text("等待联网")
    assert page.evaluate("feedback.length") == 1
    page.context.set_offline(False)
    expect(status).to_have_text("识别反馈已保存")
    [_, corrected] = page.evaluate("feedback")
    assert corrected["jpeg"] and corrected["customHeader"] is (not pages)
    sample = corrected["sample"]
    assert set(sample) == {"request_id", "model_version", "tiles", "edits", "schema_version"}
    assert sample["edits"] == [{"kind": "replace", "index": 8, "tile": "7p"}]
    assert sample["tiles"][8]["flags"] == ["disagreement"]
    assert sample["tiles"][8]["candidates"][0]["tile"] == "8p"
    assert sample["model_version"] == "fixture"

    # Turning off collection while offline must purge the queue, even after opting in again.
    review()
    page.context.set_offline(True)
    click(page, "完成，下一手")
    expect(status).to_have_text("等待联网")
    enable(False)
    enable(True)
    page.context.set_offline(False)
    click(page, "‹ 返回")
    click(page, "开始牌局")
    click(page, "玩家二和牌")
    review("玩家三", decision="候选八筒")
    click(page, "核对入账")
    click(dialog, "关闭")
    click(page, "＋ 另一家荣和")
    click(dialog, "玩家一")
    review(shared=True)
    click(page, "核对入账")
    expect(page.get_by_role("alert")).to_contain_text("合并和牌后")
    assert page.evaluate("feedback.length") == 2
    page.evaluate("window.mode='second'")
    review(shared=True)
    click(page, "核对入账")
    expect(button(dialog, "确认入账")).to_be_visible()
    assert page.evaluate("feedback.length") == 2
    page.evaluate("window.rejectFeedback = true")
    click(dialog, "确认入账")
    expect(page.locator(".record")).to_have_count(1)
    expect(page.locator("footer")).to_contain_text("待重试")
    with page.expect_download() as info:
        click(page, "导出")
    backup = info.value.path().read_text()
    assert "request_id" not in backup and "fixture" not in backup
    click(page, "单手算分")
    page.evaluate("window.rejectFeedback = false")
    click(page, "纠错收集 · 已开启")
    expect(dialog).to_contain_text("待上传 2 手")
    click(dialog, "重试上传")
    expect(dialog).to_contain_text("待上传 0 手")
    sent = page.evaluate("feedback")
    assert len({item["sample"]["request_id"] for item in sent}) == 4
    assert [item["sample"]["edits"] for item in sent[2:]].count(confirmation) == 1
    assert any(item["customHeader"] for item in sent[2:])  # an API without a negotiated form mode
    click(dialog, "完成")
    enable(False)
    print(
        "opt-in confirmations and corrections, cancellation, offline retry and multiple winners OK"
    )
    if pages:
        enable(True)
        review()
        page.context.set_offline(True)
        click(page, "完成，下一手")
        expect(status).to_have_text("等待联网")
        click(page, "识别服务设置")
        dialog.get_by_label("识别服务地址").fill("https://other.invalid")
        page.once("dialog", lambda prompt: prompt.dismiss())
        click(dialog, "保存设置")
        expect(dialog).to_be_visible()
        page.once("dialog", lambda prompt: prompt.accept())
        click(dialog, "保存设置")
        expect(status).to_have_text("不额外提交纠错样本")
        enable(True)
        page.context.set_offline(False)
        click(page, "纠错收集 · 已开启")
        expect(dialog).to_contain_text("待上传 0 手")
        click(dialog, "完成")
        assert page.evaluate("feedback.length === 4 && !window.wrongTarget")
        enable(False)
        click(page, "识别服务设置")
        click(dialog, "移除服务")
        page.reload()
        expect(button(page, "设置拍照识别")).to_be_visible()
        print("server switch confirmation, isolated feedback and removal OK")


def check_capture(browser, url, *, pages=False):
    context = browser.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
    )
    context.set_default_timeout(4000)
    context.route("https://**", lambda route: route.abort())
    page = context.new_page()
    page.goto(url)
    click(page, "单手算分")
    if pages:
        expect(button(page, "拍照识别")).to_have_count(0)
        expect(page.locator(".feedback")).to_have_count(0)
        click(page, "设置拍照识别")
        dialog = page.get_by_role("dialog")
        field = dialog.get_by_label("识别服务地址")
        field.fill("http://untrusted.invalid")
        click(dialog, "保存设置")
        expect(dialog.get_by_role("alert")).to_contain_text("HTTPS")
        field.fill("https://test.invalid/game/api/")
        dialog.get_by_label("使用该服务的登录状态").check()
        expect(dialog.get_by_role("link")).to_have_attribute(
            "href", "https://test.invalid/game/api/health"
        )
        page.route(
            "https://test.invalid/game/api/health",
            lambda route: route.fulfill(
                json={"status": "ok", "recognition_ready": True},
                headers={
                    "Access-Control-Allow-Origin": url.split("/AgariSnap")[0],
                    "Access-Control-Allow-Credentials": "true",
                },
            ),
        )
        click(dialog, "测试连接")
        expect(dialog.get_by_role("status")).to_contain_text("已就绪")
        assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth")
        click(dialog, "保存设置")
        page.reload()
        expect(page.locator(".service")).to_contain_text("https://test.invalid/game/api")
    else:
        expect(page.locator(".service")).to_have_count(0)
    img = b64decode(
        page.evaluate("""() => {
        const c=document.createElement('canvas');c.width=640;c.height=100
        return c.toDataURL('image/jpeg').split(',')[1]
    }""")
    )

    def upload():
        page.get_by_label("相册照片").set_input_files(
            {"name": "test.jpg", "mimeType": "image/jpeg", "buffer": img}
        )
        if pages:
            expect(page.get_by_role("dialog")).to_contain_text("https://test.invalid/game/api")
        click(page, "上传裁图识别")

    page.evaluate(
        """pages => {
      const real=window.fetch
      window.mode='ok'; window.pending=[]; window.feedback=[]
      window.fetch=async (path,opts) => {
        if (pages) {
          const base='https://test.invalid/game'
          if (!path.startsWith(base+'/api/') || opts.credentials!=='include'
              || opts.redirect!=='manual' || opts.referrerPolicy!=='no-referrer') {
            window.wrongTarget=true
            throw new Error('wrong service or request options')
          }
          path=path.slice(base.length)
        }
        if(path==='/api/feedback'){
          if(window.rejectFeedback) return new Response('',{status:503})
          const file=opts.body.get('image')
          window.feedback.push({
            jpeg:file.size>0 && file.type==='image/jpeg',
            customHeader:opts.headers?.['X-AgariSnap-Feedback']==='1',
            sample:JSON.parse(opts.body.get('sample'))
          })
          return Response.json({status:'saved'})
        }
        if(path!='/api/recognize') return real(path,opts)
        const id=opts.body.get('request_id')
        if(window.mode==='denied') return new Response('Sign in',{status:403})
        if(window.mode==='html') return new Response('Sign in',{headers:{'Content-Type':'text/html'}})
        if(window.mode==='fail') throw new TypeError('offline')
        if(window.mode==='timeout') await new Promise((_,reject) =>
          opts.signal.addEventListener('abort',() => reject(new DOMException('timeout','AbortError'))))
        if(window.mode==='late') await new Promise(resolve=>window.pending.push(resolve))
        const faces=window.mode==='second'
          ? ['2m','3m','4m','3m','4m','5m','6p','1s','8p','2s','3s','2s','2s']
          : [...'2343455687999'].map(n=>n+'p')
        const tiles=faces.map((tile,i)=>({
          box:[i/13,0,(i+1)/13,1],
          candidates:[{tile,score:.62},...(i===8?[{tile:'7p',score:.58}]:[])],
          flags:i===8 && window.mode!=='clean'?['disagreement']:[]
        }))
        const headers=pages && window.mode!=='second'
          ? {'AgariSnap-Feedback-Mode':'trusted-origin'} : {}
        return Response.json({request_id:id,model_version:'fixture',tiles},{headers})
      }
    }""",
        pages,
    )
    click(page, "拍照识别")
    expect(page.get_by_role("alert")).to_contain_text("相机不可用")
    click(page, "荣和")
    button(page, "西家").last.click()
    click(page, "表指示牌")
    page.get_by_role("dialog").get_by_title("六筒").click()
    click(page, "确定")
    for mode, message in [("denied", "登录已过期"), ("html", "登录已过期"), ("fail", "无法连接")]:
        page.evaluate("(mode)=>window.mode=mode", mode)
        upload()
        expect(page.get_by_role("alert")).to_contain_text(message)
        expect(button(page, "荣和")).to_have_attribute("aria-pressed", "true")
    page.evaluate("window.mode='timeout'")
    upload()
    expect(page.get_by_role("alert")).to_contain_text("识别超时", timeout=11000)
    expect(button(page, "荣和")).to_have_attribute("aria-pressed", "true")
    page.evaluate("window.mode='late'")
    upload()
    expect(button(page, "改用手输")).to_be_visible()
    click(page, "一万")
    page.evaluate("pending.shift()()")
    expect(button(page, "第1张一万")).to_be_visible()
    upload()
    expect(button(page, "改用手输")).to_be_visible()
    page.evaluate("window.mode='ok'")
    upload()
    expect(page.locator(".rack-tiles button")).to_have_count(13)
    click(page, "＋ 补和牌张")
    click(page, "八筒")
    expect(page.locator(".points strong")).to_have_text("12,000")
    click(page, "第9张八筒")
    expect(page.locator(".zoom")).to_be_visible()
    click(page, "候选七筒")
    page.evaluate("pending.shift()()")
    expect(page.locator(".points strong")).to_have_text("16,000")
    expect(button(page, "第10张七筒")).to_be_visible()
    upload()
    expect(page.locator(".rack-tiles .flagged")).to_have_count(1)
    click(page, "移除照片")
    expect(page.locator(".rack-tiles .flagged")).to_have_count(1)
    click(page, "第9张八筒")
    click(page, "七筒")
    expect(page.locator(".rack-tiles .flagged")).to_have_count(0)
    click(page, "＋ 补和牌张")
    click(page, "八筒")
    expect(page.locator(".points strong")).to_have_text("16,000")
    click(page, "完成，下一手")
    expect(page.locator(".original img")).to_have_count(0)
    upload()
    expect(page.locator(".rack-tiles .flagged")).to_have_count(1)
    click(page, "第1张二筒")
    click(page, "转为吃碰杠")
    click(page.get_by_role("dialog"), "确定")
    expect(page.locator(".rack-tiles .flagged")).to_have_attribute("aria-label", "第6张八筒")
    click(page, "第6张八筒")
    expect(button(page, "候选七筒")).to_be_visible()
    expect(button(page, "识别正确")).to_have_count(0)
    click(page, "候选八筒")
    expect(page.locator(".rack-tiles .flagged")).to_have_count(0)
    click(page, "清空")
    expect(page.locator(".original img")).to_have_count(0)
    print(
        "F001-A/B/C/D camera denial, expired auth, offline, stale response and payment correction OK"
    )
    check_feedback(page, upload, pages=pages)
    context.close()


class Preview(SimpleHTTPRequestHandler):
    update = False

    def do_GET(self):
        if self.path == "/sw.js" and self.update:
            source = (Path(self.directory) / "sw.js").read_bytes() + b"\n// Next version\n"
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.send_header("Content-Length", str(len(source)))
            self.end_headers()
            self.wfile.write(source)
        else:
            super().do_GET()


def check_update(browser, url):
    context = browser.new_context()
    try:
        page = context.new_page()
        page.goto(url)
        wait_for_controller(page)
        click(page, "单手算分")
        click(page, "试用示例")
        context.set_offline(True)
        expect(page.locator(".status")).to_contain_text("离线 · 可手输")
        Preview.update = True
        context.set_offline(False)
        expect(page.locator(".notice")).to_contain_text("新版本已就绪", timeout=15000)
        expect(page.locator(".points strong")).to_have_text("2,000")
        assert page.evaluate("async () => !!(await navigator.serviceWorker.ready).waiting")
        page.close()
        page = context.new_page()
        page.goto(url)
        page.wait_for_function(
            "async () => !(await navigator.serviceWorker.ready).waiting", timeout=15000
        )
        expect(page.locator(".notice")).to_have_count(0)
        print("update on reconnect, no forced reload and worker handoff OK")
    finally:
        context.close()
        Preview.update = False


def check(url, *, preview=False):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for width in (320, 390, 1200):
            check_browser(browser, url, width)
        check_records(browser, url)
        check_capture(browser, url)
        check_landscape(browser, url)
        if preview:
            check_update(browser, url)
        browser.close()
        # Use Chromium's generated video feed. The camera and photo picker share the crop stage.
        camera = pw.chromium.launch(
            args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
        )
        page = camera.new_page(permissions=["camera"], viewport={"width": 390, "height": 844})
        page.goto(url)
        click(page, "单手算分")
        click(page, "拍照识别")
        video = page.locator("video")
        expect(video).to_be_visible()
        expect(video).to_have_js_property("readyState", 4, timeout=8000)
        page.evaluate(
            "window.cameraTrack = document.querySelector('video').srcObject.getVideoTracks()[0]"
        )
        click(page, "拍摄")
        expect(page.locator("canvas")).to_be_visible()
        assert page.evaluate("cameraTrack.readyState") == "ended"
        click(page, "旋转")
        click(page, "全图")
        click(page, "关闭")
        expect(page.locator("canvas")).to_have_count(0)
        camera.close()
        print("simulated camera: preview, shutter, rotation and media cleanup OK")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--production", action="store_true")
    parser.add_argument("--pages", action="store_true")
    args = parser.parse_args()
    if args.production:
        check("http://127.0.0.1:8225/")
        return
    if args.pages:
        dist = Path(__file__).resolve().parents[1] / "web" / "dist-pages"
        with TemporaryDirectory() as root, sync_playwright() as pw:
            (Path(root) / "AgariSnap").symlink_to(dist, target_is_directory=True)
            handler = partial(Preview, directory=root)
            with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
                Thread(target=server.serve_forever, daemon=True).start()
                url = f"http://127.0.0.1:{server.server_port}/AgariSnap/"
                try:
                    browser = pw.chromium.launch()
                    check_browser(browser, url, 390)
                    check_capture(browser, url, pages=True)
                    browser.close()
                finally:
                    server.shutdown()
        return
    dist = Path(__file__).resolve().parents[1] / "web" / "dist"
    handler = partial(Preview, directory=str(dist))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            check(f"http://127.0.0.1:{server.server_port}/", preview=True)
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
