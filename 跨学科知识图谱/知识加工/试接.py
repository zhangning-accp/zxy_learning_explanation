"""把一个经审核的增量试接到隔离目录，绝不直接覆盖正式文件。"""
import argparse
import json
import tempfile
from contextlib import closing
from pathlib import Path

from 标准库 import DATA, OUT, open_db, read
from 审核 import pair, screen
from 选点 import prepare
from validate import validate, validate_updates
from public_data import export_data


def points(curriculum):
    return {p["id"]: p.get("platformCode") or "local:" + p["id"]
            for b in curriculum["books"] for c in b["chapters"]
            for l in c["lessons"] for p in l["points"]}


def append_points(db, curriculum, items, codes):
    added = set()
    for item in items:
        book = next(b for b in curriculum["books"] if b["id"] == item["book"])
        chapter = next(c for c in book["chapters"] if c["number"] == item["chapter"])
        lessons, new = chapter["lessons"], item["lesson"]
        current = next((l for l in lessons if l["id"] == new["id"]), None)
        if current:
            if current["name"] != new["name"]:
                raise ValueError("课名与项目记录不一致")
            current["points"].extend(new["points"])
        else:
            at = [l["id"] for l in lessons].index(item["before"]) if item.get("before") else len(lessons)
            lessons.insert(at, new)
        if "coverage" in item:
            chapter["coverage"] = item["coverage"]
        for p in new["points"]:
            code = p["platformCode"]
            raw = db.execute("SELECT * FROM points WHERE code=?", (code,)).fetchone()
            if (not raw or code not in codes or raw["status"] != "未收录" or not raw["book"]
                    or raw["subject"] != book["subject"] or raw["name"] != p["name"]
                    or not p["content"].strip()):
                raise ValueError(f"{code} 来源、名称、状态或内容不符")
            seen = {r[0] for r in db.execute(
                "SELECT DISTINCT project_book FROM points WHERE book=? AND project_book IS NOT NULL",
                (raw["book"],))}
            if book["id"] not in seen:
                raise ValueError(f"{code} 新版本须先核实教材对应关系")
            added.add(code)
    ids = points(curriculum)
    for item in items:
        for p in item["lesson"]["points"]:
            expected = {r[0] for r in db.execute(
                "SELECT a FROM links WHERE b=? AND kind='PREREQUISITE'", (p["platformCode"],))}
            prereq = p["prerequisites"] if "prerequisites" in p else (
                [p["prerequisite"]] if "prerequisite" in p else [])
            if {ids[k] for k in prereq} != expected:
                raise ValueError(f"{p['id']} 与底库直接先修不符")
    return added


def trial(db, draft, out):
    batch = prepare(db, draft["codes"], draft["limit"])
    if batch["version"] != draft["version"]:
        raise ValueError("审核期间图谱或原包已变化，请重新检索")
    c, g, u = [read(DATA / (f + ".json")) for f in ("curriculum", "relations", "updates")]
    old = {r["id"] for r in g["relations"]}
    added = append_points(db, c, draft["add"], batch["codes"])
    if {v["id"] for v in draft["checks"] if v["note"].strip()} != added:
        raise ValueError("新增点缺逐点核对或编号错误")
    ids = points(c)
    occupied = {pair(ids[r["a"]["pointId"]], ids[r["b"]["pointId"]]) for r in g["relations"]
                if all("pointId" in r[t] for t in "ab")}
    walks = {min(tuple(w["relations"]), tuple(reversed(w["relations"]))) for w in g["walks"]}
    changes = {}
    for entry in draft["rels"]:
        r = entry["rel"]
        key = pair(*(ids[r[t]["pointId"]] for t in "ab"))
        if key in occupied or not r["question"].strip() or not entry["note"].strip():
            raise ValueError(f"重复或缺少问题及依据 {key}")
        occupied.add(key)
        changes[r["id"]] = key
        g["relations"].append(r)
        if entry.get("walk"):
            w = entry["walk"]
            route = tuple(w["relations"])
            signature = min(route, route[::-1])
            if signature in walks or r["id"] not in route or not w["idea"].strip():
                raise ValueError(f"重复或无关的组合 {route}")
            walks.add(signature)
            g["walks"].append(w)
    screen(db, batch, draft["decisions"], old, changes)
    c["source"]["智启离线资料"] = draft["sourceNote"]
    u.insert(0, draft["update"])
    validate(c, g)
    validate_updates(u, g)
    out.mkdir()
    for name, doc in [("curriculum", c), ("relations", g), ("updates", u)]:
        (out / (name + ".json")).write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", "utf-8")
    with tempfile.TemporaryDirectory() as preview:
        export_data(out, preview)
    report = {k: draft[k] for k in ("version", "codes", "limit", "decisions", "checks")}
    report["evidence"] = {v["rel"]["id"]: v["note"] for v in draft["rels"]}
    (out / "审核.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", "utf-8")
    print("试接通过", out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("draft", type=Path)
    parser.add_argument("name", help="本地新子目录名称")
    args = parser.parse_args()
    if not args.name.isidentifier():
        parser.error("请使用中文或英文开头的目录名")
    with closing(open_db()) as db:
        trial(db, read(args.draft), OUT / args.name)
