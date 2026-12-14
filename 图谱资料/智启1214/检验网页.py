"""用 Playwright 检查实际网页，覆盖双击文件及本机 HTTP 两种入口。"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import quote

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parent / "底库"


def check(page, url, mode):
    page.goto(url)
    page.wait_for_function("""() => !document.querySelector('#query').disabled ||
        document.querySelector('#count').textContent === '未加载'""", timeout=30000)
    print(url.split(":")[0], page.locator("#scope").inner_text(),
          page.locator("#count").inner_text(), flush=True)
    expect(page.locator("#subject_name option")).to_have_count(17, timeout=1000)
    expect(page.locator("#scope")).to_have_text("16 科 · 346 册 · " + mode)
    expect(page.locator("#count")).to_have_text("59,819 个知识点")
    for key, value in (("subject_name", "数学"), ("school_system", "六三制"),
                       ("edition", "人教版"), ("grade", "七年级"), ("volume", "上册"),
                       ("chapter", "章码 02")):
        page.select_option("#" + key, value)
    expect(page.locator("#count")).to_have_text("68 个知识点")
    page.locator("#reset").click()
    page.locator("#query").fill("C-MATH7A-40136")
    expect(page.locator("#count")).to_have_text("1 个知识点")
    expect(page.locator("#detail")).to_contain_text("虎门销烟")


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    with sync_playwright() as pw, ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page()
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/"
            check(page, (ROOT / "index.html").as_uri(), "离线")
            check(page, url, "本地")
            # 任一分科 JSON 不可用时，也应能用完整的离线备份检索。
            page.route(url + quote("分科/数学.json"), lambda route: route.abort())
            check(page, url, "离线")
        finally:
            server.shutdown()
            browser.close()
