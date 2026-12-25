# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.58.0"]
# ///
"""Run offline scoring, table recovery and camera/error checks with real browser storage."""

import argparse
from base64 import b64decode
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def click(page, name):
    button(page, name).click()


def score_hand(page):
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
    click(page, "表指示牌")
    page.get_by_role("dialog").get_by_title("东", exact=True).click()
    click(page, "确定")
    click(page, "荣和")


def check_table(page, url):
    click(page, "四人牌局")
    click(page, "开始牌局")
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
    click(page, "玩家一立直")
    click(page, "立直")
    click(page, "确认入账")
    expect(page.locator(".record")).to_have_count(2)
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
    print("offline full hanchan, undo, double tap, bad/good import, PT and recovery OK")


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
        expect(page.locator(".palette .tile")).to_have_count(37)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(page.locator(".status")).to_have_text("离线已就绪", timeout=15000)
        page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
        context.set_offline(True)
        page.close()
        page = context.new_page()
        page.goto(url)
        score_hand(page)
        button(page, "西家").last.click()
        expect(page.locator(".points strong")).to_have_text("2,000")
        click(page, "第2张三万")
        click(page, "设为和牌张")
        expect(page.locator(".points strong")).to_have_text("1,300")
        expect(page.locator(".rack-tiles button")).to_have_count(14)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("fetch('/api/health').then(() => false, () => true)")
        if width == 390:
            check_table(page, url)
        assert not errors, errors
        print(f"{width}px offline cold start and scoring OK")
    finally:
        context.close()


def check_capture(browser, url):
    context = browser.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
    )
    context.set_default_timeout(4000)
    page = context.new_page()
    page.goto(url)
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
        click(page, "上传裁图识别")

    page.evaluate("""() => {
      const real=window.fetch
      window.mode='ok'; window.pending=[]
      window.fetch=async (path,opts) => {
        if(path!='/api/recognize') return real(path,opts)
        const id=opts.body.get('request_id')
        if(window.mode==='denied') return new Response('Sign in',{status:403})
        if(window.mode==='html') return new Response('Sign in',{headers:{'Content-Type':'text/html'}})
        if(window.mode==='fail') throw new TypeError('offline')
        if(window.mode==='timeout') await new Promise((_,reject) =>
          opts.signal.addEventListener('abort',() => reject(new DOMException('timeout','AbortError'))))
        if(window.mode==='late') await new Promise(resolve=>window.pending.push(resolve))
        const tiles=[...'2343455687999'].map((n,i)=>({
          box:[i/13,0,(i+1)/13,1],
          candidates:[{tile:n+'p',score:.62},...(i===8?[{tile:'7p',score:.58}]:[])],
          flags:i===8?['disagreement']:[]
        }))
        return Response.json({request_id:id,model_version:'fixture',tiles})
      }
    }""")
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
    print(
        "F001-A/B/C/D camera denial, expired auth, offline, stale response and payment correction OK"
    )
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
        page.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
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
        check_capture(browser, url)
        if preview:
            check_update(browser, url)
        browser.close()
        # Use Chromium's generated video feed. The camera and photo picker share the crop stage.
        camera = pw.chromium.launch(
            args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
        )
        page = camera.new_page(permissions=["camera"], viewport={"width": 390, "height": 844})
        page.goto(url)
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
    if parser.parse_args().production:
        check("http://127.0.0.1:8080/")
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
