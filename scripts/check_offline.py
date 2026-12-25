# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.58.0"]
# ///
"""Exercise the production build on a temporary loopback port."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright


def check_browser(browser, url, width):
    context = browser.new_context(
        viewport={"width": width, "height": 800},
        is_mobile=width < 600,
        has_touch=width < 600,
    )
    try:
        errors = []
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        expect(page.locator(".points strong")).to_have_text("2,000")
        expect(page.locator(".tiles svg")).to_have_count(14)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # First activation must take control of this tab before we disconnect it.
        page.wait_for_function(
            "navigator.serviceWorker.controller?.state === 'activated'", timeout=15000
        )
        context.set_offline(True)
        page.reload()
        page.get_by_role("button", name="三万").click(timeout=5000)
        expect(page.locator(".points strong")).to_have_text("1,300")
        expect(page.locator(".yaku")).to_have_text("断幺九")
        assert page.evaluate("fetch('/api/health').then(() => false, () => true)")
        page.close()
        reopened = context.new_page()
        reopened.goto(url)
        expect(reopened.locator(".points strong")).to_have_text("2,000")
        assert not errors, errors
        print(f"{width}px offline scoring OK")
    finally:
        context.close()


def main():
    dist = Path(__file__).resolve().parents[1] / "web" / "dist"
    handler = partial(SimpleHTTPRequestHandler, directory=str(dist))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch()
                for width in (320, 390, 1200):
                    check_browser(browser, f"http://127.0.0.1:{server.server_port}/", width)
                browser.close()
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
