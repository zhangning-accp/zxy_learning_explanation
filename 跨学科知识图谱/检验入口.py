"""在本地用 Playwright 检查学科、教材、问题入口和双向探索。"""
import json
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from preview import prepare_site


ROOT = Path(__file__).resolve().parent


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), page.url


def explore(page, link, relation, side, names):
    key = relation["id"]
    other = "a" if side == "b" else "b"
    expect(link).to_have_attribute("href", "#explore/" + key + ("/b" if side == "b" else ""))
    link.click()
    host = page.locator("#exploration")
    expect(host.locator(".on-path small")).to_have_text(
        [names[relation[s]["subject"]] for s in (side, other)])
    expect(host.locator(".relation-actions a").first).to_have_attribute("href", "#relation/" + key)
    arrow = host.locator(".point-lines g.lit polygon")
    if relation["type"] == "工具迁移":
        # 箭头尖端应在使用方卡片边界，翻转起点后也要指向同一科。
        target = relation["b" if relation["toolFrom"] == "a" else "a"]["subject"]
        expect(arrow).to_have_count(1)
        assert arrow.evaluate("""(tip, subject) => {
            const box = tip.closest('.point-board').querySelector('.on-path.s-' + subject).getBoundingClientRect();
            const {a, b, e:x, f:y} = tip.getScreenCTM();
            const near = (v, edge) => Math.abs(v - edge) < 2;
            return x >= box.left - 2 && x <= box.right + 2 && y >= box.top - 2 && y <= box.bottom + 2 &&
                (a > .9 && near(x, box.left) || a < -.9 && near(x, box.right) ||
                 b > .9 && near(y, box.top) || b < -.9 && near(y, box.bottom));
        }""", target), (key, side, target)
    else:
        expect(arrow).to_have_count(0)
    fits(page)


def check_salt(page, relations, names):
    desk = page.locator(".salt")
    expect(desk).to_be_visible()
    masses = desk.locator("dd")
    ratio = desk.locator("#salt-ratio")
    def action(key):
        desk.locator(f'[data-action="{key}"]').click()

    expect(masses).to_have_text(["100 克", "10 克", "0 克"])
    expect(ratio).to_contain_text("10 ÷ 110 ≈ 9.1%")
    for _ in range(3):
        action("salt")
    expect(ratio).to_contain_text("36 ÷ 136 ≈ 26.5%")
    for index, side in enumerate("ab"):
        explore(page, desk.locator("#salt-link a").nth(index), relations["K371"], side, names)
        page.go_back()
        expect(masses).to_have_text(["100 克", "36 克", "4 克"])
    action("stir")
    expect(desk.locator('#salt-link a[href="#explore/K362"]')).to_be_visible()
    expect(masses).to_have_text(["100 克", "36 克", "4 克"])
    action("water")
    expect(masses).to_have_text(["125 克", "40 克", "0 克"])
    expect(ratio).to_contain_text("40 ÷ 165 ≈ 24.2%")
    action("evaporate")
    expect(desk.locator("#salt-reason")).to_contain_text("4 克盐")
    expect(desk.locator('#salt-link a[href="#explore/K367/b"]')).to_be_visible()
    for _ in range(4):
        action("evaporate")
    expect(masses).to_have_text(["0 克", "0 克", "40 克"])
    expect(ratio).to_contain_text("没有溶液")
    expect(desk.locator('[data-action="evaporate"]')).to_be_disabled()
    action("water")
    expect(masses).to_have_text(["25 克", "9 克", "31 克"])
    action("reset")
    expect(masses).to_have_text(["100 克", "10 克", "0 克"])
    fits(page)
    explore(page, desk.locator('a[href="#explore/K359/b"]'), relations["K359"], "b", names)


def check_sound(page, relations, names):
    desk = page.locator(".sound")
    expect(desk).to_be_visible()
    notes = desk.locator(".sound-roll button")
    expect(notes).to_have_count(8)
    notes.first.click()
    expect(notes.first).to_have_text("2")
    notes.last.focus()
    page.keyboard.press("Enter")
    expect(notes.last).to_have_text("2")
    desk.locator("#sound-reset").click()
    expect(notes).to_have_text(list("13564321"))
    expect(desk.locator("#sound-reset")).to_be_hidden()
    # 同一段六拍旋律从音乐出发，也能从另一科反向探索。
    for mode, key in (("tone", "K329"), ("pitch", "K322"), ("quiet", "K324"), ("slow", "K327")):
        tab = desk.locator(f'button[data-mode="{mode}"]')
        tab.click()
        expect(tab).to_have_attribute("aria-pressed", "true")
        desk.locator("#sound-b").click()
        expect(desk.locator(".sound-roll")).to_have_attribute("data-voice", mode)
        expect(desk.locator("#sound-now")).to_contain_text("75 拍/分" if mode == "slow" else "150 拍/分")
        fits(page)
        for index, side in enumerate("ba"):
            explore(page, desk.locator("#sound-clue a").nth(index), relations[key], side, names)
            expect(desk.locator(".playing")).to_have_count(0)
            page.go_back()
            expect(desk).to_be_visible()
    pair = desk.locator("#sound-pair")
    pair.click()
    expect(pair).to_have_text("停止播放")
    pair.click()
    expect(desk.locator(".sound-roll i")).to_be_hidden()
    explore(page, desk.locator(".sound-art"), relations["K339"], "a", names)


def check(page, url, graph, curriculum):
    names = {s["id"]: s["name"] for s in graph["subjects"]}
    relations = {r["id"]: r for r in graph["relations"]}
    page.goto(url)
    nav = page.locator(".sections")
    expect(nav.locator('[href="#graph"]')).to_have_attribute("aria-current", "page")
    fits(page)

    suggestion = page.locator("#suggested a")
    expect(suggestion).to_have_attribute("href", "#topic/salt")
    suggestion.click()
    check_salt(page, relations, names)
    page.goto(url + "#books/chem9b/09")
    page.locator('#curriculum a[href="#topic/salt"]').click()
    expect(page.locator(".salt")).to_be_visible()
    nav.locator('[href="#graph"]').click()
    expect(page.locator(".salt")).to_be_hidden()
    page.locator("#next-question").click()
    expect(suggestion).to_have_attribute("href", "#topic/sound")
    suggestion.click()
    check_sound(page, relations, names)
    nav.locator('[href="#graph"]').click()
    page.locator("#next-question").click()
    page.locator("#next-question").click()
    expect(suggestion).to_have_attribute("href", "#topic/track")
    suggestion.click()
    field = page.locator(".field")
    expect(field).to_be_visible()
    expect(field.locator("button")).to_have_count(4)
    for key in ("K239", "K236", "K280", "K238"):
        for index, side in enumerate("ab"):
            pin = field.locator(f'button[data-edge="{key}"]')
            pin.click()
            expect(field.locator('[aria-pressed="true"]')).to_have_attribute("data-edge", key)
            expect(field.locator("#field-question strong")).to_have_text(relations[key]["question"])
            expect(page.locator(f'tr[id="relation/{key}"]')).to_be_visible()
            fits(page)
            explore(page, field.locator(".question-choices a").nth(index), relations[key], side, names)
            page.go_back()
            expect(field).to_be_visible()
    nav.locator('[href="#graph"]').click()
    expect(field).to_be_hidden()

    frame = page.locator(".map-frame")
    expect(frame).to_have_attribute("open", "")
    expect(frame.locator(".node")).to_have_count(len(names))
    page.locator(".enlarge").click()
    expect(page.locator(".sky-view")).to_be_visible()
    page.locator(".map-canvas .s-math.node").click()
    expect(page.locator(".node.s-math")).to_have_attribute("aria-current", "true")
    page.keyboard.press("Escape")
    expect(page.locator(".overview .map-frame")).to_be_visible()
    page.locator("#compare-toggle").check()
    page.locator(".node.s-hist").click()
    pair = {k for k,r in relations.items() if {r[s]["subject"] for s in "ab"} == {"hist", "math"}}
    shown = page.locator("tbody tr:visible .id")
    expect(shown).to_have_count(len(pair))
    assert set(shown.all_text_contents()) == pair
    expect(page.locator(".edges .is-related")).to_have_count(1)
    first = suggestion.get_attribute("href")
    page.locator("#next-question").click()
    assert first != suggestion.get_attribute("href")
    assert suggestion.get_attribute("href").split("/")[1] in pair
    page.locator(".type-picker select").select_option("工具迁移")
    expect(shown).to_have_count(sum(relations[k]["type"] == "工具迁移" for k in pair))
    search = page.locator(".search input")
    search.fill("没有匹配的搜索词")
    expect(page.locator(".no-relations")).to_be_visible()
    page.locator(".clear-results").click()
    expect(shown).to_have_count(len(relations))
    search.fill("山顶洞 穿孔")
    expect(page.locator('tr[id="relation/K208"]')).to_be_visible()
    page.locator(".clear-filter").click()
    expect(search).to_have_value("")
    page.locator('.topics a[href="#topic/geometry"]').click()
    expect(page.locator(".geometry-intro")).to_be_visible()
    expect(page.locator('tr[id="relation/K64"]')).to_be_visible()
    expect(page.locator('tr[id="relation/K35"]')).to_be_visible()
    expect(page.locator('tr[id="relation/K2"]')).to_be_visible()
    page.locator('.geometry-intro a[href="#books/math7a/06"]').click()
    expect(page.locator("#curriculum .book-layout")).to_contain_text("几何图形初步")
    page.go_back()
    page.locator('.geometry-intro a[href="#explore/K64"]').click()
    expect(page.locator("#exploration .on-path small")).to_have_text(["数学", "劳动"])
    nav.locator('[href="#graph"]').click()
    page.locator("#open-updates").click()
    expect(page.locator("#updates li").first).to_be_visible()
    page.keyboard.press("Escape")
    fits(page)

    nav.locator('[href="#books"]').click()
    shelf = page.locator("#curriculum .bookshelf")
    expect(shelf.locator("a")).to_have_count(len({b["subject"] for b in curriculum["books"]}))
    expect(page.locator("#curriculum [aria-current], #curriculum .book-layout")).to_have_count(0)
    fits(page)
    shelf.locator("a").last.click()
    expect(page.locator("#curriculum .book-layout")).to_be_visible()
    if page.locator(".book-switch").is_visible():
        page.locator(".book-switch select").first.select_option("#books/math7a")
        expect(page.locator(".contents .chapter-link").first).to_contain_text("有理数")
        page.locator(".book-switch select").last.select_option("#books/math7b")
        expect(page).to_have_url(url + "#books/math7b")
    nav.locator('[href="#books"]').click()
    expect(shelf).to_be_visible()

    questions = nav.locator('[href="#questions"]')
    questions.click()
    cards = page.locator("#learning .question-pair")
    expect(cards).to_have_count(len(graph["starters"]))
    expected_starts = {names[r[side]["subject"]] for r in relations.values() for side in "ab"}
    actual_starts = set(cards.locator(".question-choices a:first-child").all_text_contents())
    assert actual_starts == expected_starts, f"缺少起步问题的学科 {expected_starts - actual_starts}"
    fits(page)
    for index, item in enumerate(graph["starters"]):
        card = cards.nth(index)
        expect(card.locator("h3")).to_have_text(item["title"])
        relation = relations[item["relation"]]
        first = item["start"]
        for i, side in enumerate((first, "b" if first == "a" else "a")):
            choice = card.locator("a").nth(i)
            expect(choice).to_have_text(names[relation[side]["subject"]])
            explore(page, choice, relation, side, names)
            questions.click()

    for path in curriculum["paths"]:
        page.locator(f'#learning a[href="#questions/{path["id"]}"]').click()
        expect(page.locator("#learning .path h3")).to_have_text(path["title"])
        expect(page.locator("#learning .steps li")).to_have_count(len(path["steps"]))
        expect(page.locator(f'#learning a[href="#explore/{path["relation"]}"]')).to_be_visible()
        fits(page)
        questions.click()

    # 先选 B 科，再加 A 科。两科筛选应保持第一个选择为探索起点。
    sample = next(r for r in relations.values() if r.get("toolFrom") == "b")
    a, b = (sample[s]["subject"] for s in "ab")
    nav.locator('[href="#graph"]').click()
    page.locator(f'.filters .s-{b}').click()
    row = page.locator(f'tr[id="relation/{sample["id"]}"] .why a').first
    explore(page, row, sample, "b", names)
    explore(page, page.locator("#exploration .explore-heading a"), sample, "a", names)
    nav.locator('[href="#graph"]').click()
    page.locator(f'.filters .s-{b}').click()
    page.locator("#compare-toggle").check()
    expect(page.locator(f".filters .s-{b}.is-compared")).to_be_visible()
    page.locator(f'.filters .s-{a}').click()
    expected = {r["id"] for r in relations.values() if {r["a"]["subject"], r["b"]["subject"]} == {a, b}}
    visible = page.locator("tbody tr:visible .id")
    expect(visible).to_have_count(len(expected))
    assert set(visible.all_text_contents()) == expected
    fits(page)
    explore(page, row, sample, "b", names)


def check_site(directory):
    for f in Path(directory).rglob("*"):
        if f.is_file():
            assert not re.search(r"智[启啟]|zhiqi|zq\.aiec|platformCode|platformPrerequisite", f.read_text("utf-8"), re.I), f
    graph, curriculum = [json.loads((ROOT / "data" / name).read_text("utf-8"))
                         for name in ("relations.json", "curriculum.json")]
    handler = partial(Handler, directory=directory)
    with sync_playwright() as pw, ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        browser = pw.chromium.launch(channel="chrome")
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/"
        try:
            for width in (375, 768, 1280):
                page = browser.new_page(viewport={"width": width, "height": 900}, has_touch=width < 1000)
                page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
                errors = []
                page.on("pageerror", lambda exc: errors.append(str(exc)))
                check(page, url, graph, curriculum)
                assert not errors, errors
                page.close()
                print(width, "像素，学科、教材、问题与双向箭头检查通过", flush=True)
        finally:
            server.shutdown()
            browser.close()


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        prepare_site(ROOT, directory)
        check_site(directory)
