"""从智启原包生成本地初中索引。正式图谱仅用于对照。"""
import argparse
import base64
import gzip
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

from 核对智启 import DATA, audit, location, project
from 检验底库 import validate


HERE = Path(__file__).resolve().parent

# 只对这次已逐条核过的记录补注，不据此更名、调课、改平台码。
NOTES = {
    "C-MATH7A-40175": "名称止于“学生能在实际问题”，课号还跨越多章。",
    "C-MATH7A-40255": "名称止于“学生能在工程、几何”，待回查原始学习目标。",
    "C-MATH7A-40268": "名称止于“等图形序列”，待回查完整任务。",
    "C-chn_api_v1621-177469": "项目写作课与包内阅读综合实践的归属不同。",
    "C-chn_api_v1623-169235": "项目第三单元写作与包内第五单元写作的归属不同。",
    "C-chn_api_v1623-169236": "项目第三单元写作与包内第五单元写作的归属不同。",
    "C-hist_tb_63_7a-128103": "蓝田头骨完整程度的说法偏强，郧县人测年有新研究。正式图谱只取发现地点和化石类型，见第六轮逐课核对。",
    "C-hist_tb_63_7a-128110": "原包误写浙江余姚。已对照统编七上第 3 课与国家发展改革委资料，正式图谱采用杭州余杭。原文留存供复核。",
    "C-hist_tb_63_7a-128111": "区分陶寺古城与整个遗址的年代范围。观象台用途按教材保留推测语气，见第六轮逐课核对。",
    "C-hist_tb_63_7a-128149": "原名末尾混入未闭合的编校备注。底库保留原名，正式图谱按本条正文校正为“张骞通西域”。",
    "C-hist_tb_63_7a-128152": "分清班超出使西域与班超派甘英出使大秦。前者为公元 73 年，后者为公元 97 年，见第三十二轮逐课核对。甘英在海边折返。",
    "C-mor_api_v1818-204075": "新版第二单元第六课《中国腾飞谱新篇》，旧版对照《共筑生命家园》。学校版次待核。",
    "C-mor_api_v1818-204078": "新版第二单元第六课《中国腾飞谱新篇》，旧版对照《共筑生命家园》。学校版次待核。",
}


def archive_path(item):
    # 这份 macOS 压缩包使用了 UTF-8 路径，但没有给所有文件设置 UTF-8 标志。
    if item.flag_bits & 0x800 or item.filename.isascii():
        return item.filename
    return item.filename.encode("cp437").decode("utf-8")


def placement(mode, props, where):
    chapter = props.get("chapter_code")
    title = f"章码 {chapter}" if chapter else "章节待核"
    if mode == "课时字段":
        return title, where
    if mode == "活动线索":
        unit, sep, lesson = where.partition(" / ")
        if sep and unit.strip() and lesson.strip():
            return unit.strip(), lesson.strip()
        return title, where
    # 多课名可能与多课号的数量、次序都不同。仅归入待核组，原字段另存。
    return title, {"多课号或多课名": "多课归属待核", "多处活动": "多处活动待核", "无定位": "课时待补"}[mode]


def flags_for(name, props, mode, where, repeated):
    flags = []
    if mode == "无定位":
        flags.append("缺课时定位")
    if mode in ("多课号或多课名", "多处活动"):
        flags.append(mode)
    if mode == "活动线索" and where.count(" / ") > 1:
        flags.append("活动路径多段")
    if mode == "多课号或多课名":
        codes = re.split("[;；]", props.get("lesson_code", ""))
        if len(codes) != len(re.split("[;；]", where)):
            flags.append("课号与课名数量不符")
        if len({x.split("-")[-4] for x in codes if x.startswith("RJ-SX-")}) > 1:
            flags.append("课号跨章")
    if repeated:
        flags.append("同册同名")
    if not props.get("description", "").strip():
        flags.append("缺少说明")
    elif props["description"] in (name, "本知识点的学习目标为：" + name):
        flags.append("说明复述名称")
    if (name.count('"') % 2 or name.count("“") != name.count("”")
            or name.count("(") + name.count("（") != name.count(")") + name.count("）")):
        flags.append("名称符号未配对")
    return flags


def index_book(nodes, contexts, local):
    concepts = {k: n for k, n in nodes.items() if n["node_kind"] == "Concept"}
    repeats = Counter(n["name"] for n in concepts.values())
    groups, points = {}, {}
    for code, node in concepts.items():
        props, name = node["properties"], node["name"]
        mode, where = location(node, contexts)
        chapter, lesson = placement(mode, props, where)
        groups.setdefault(chapter, {}).setdefault((lesson, mode), []).append(code)
        flags = flags_for(name, props, mode, where, repeats[name] > 1)
        point = {"name": name, "flags": flags}
        for field in ("description", "mastery_indicator", "chapter_code", "lesson", "lesson_code", "section_code"):
            if props.get(field):
                point[field] = props[field]
        if contexts[code]:
            point["contexts"] = sorted(contexts[code])
        if code in local:
            info = local[code]
            point["project"] = info
            if info["status"] == "待核":
                flags.append("项目待核")
            if info["name"] != name:
                flags.append("项目名称差异")
            if props.get("chapter_code") and props["chapter_code"] != info["chapter"]:
                flags.append("项目章码差异")
        if code in NOTES:
            point["note"] = NOTES[code]
            flags.append("人工复核")
        points[code] = point
    chapters = [
        {"title": title, "lessons": [
            {"title": label, "mode": mode, "ids": ids}
            for (label, mode), ids in lessons.items()
        ]} for title, lessons in groups.items()
    ]
    return {"chapters": chapters, "points": points}


def relation(edge, a, b):
    return {"id": edge["id"], "type": edge["type"], "from": a, "to": b,
            "evidence": edge.get("properties", {}).get("evidence", "")}


def project_links(records, labels):
    """已有跨科关系单独存放，不混到智启的学科内关系中。"""
    graph = json.loads((DATA / "relations.json").read_text(encoding="utf-8"))
    subjects = {s["id"]: s["name"] for s in graph["subjects"]}
    points = {p["id"]: p for *_, p, links in records if "id" in p}

    def endpoint(end):
        point = points.get(end.get("pointId"))
        return {"subject": subjects[end["subject"]], "name": point["name"] if point else end["point"],
                "code": point.get("platformCode") if point else None}

    return {e["id"]: {"a": endpoint(e["a"]), "b": endpoint(e["b"]), "type": e["type"],
                      "toolFrom": e.get("toolFrom"), "explanation": e["explanation"]}
            for e in graph["relations"] if e["id"] in labels}


def build(archive, out):
    source = {"archive": archive.name, "sha256": hashlib.sha256(archive.read_bytes()).hexdigest()}
    records = list(project())
    local = {p["platformCode"]: {"status": status, "book": book, "chapter": chapter, "lesson": lesson,
                                 "id": p.get("id"), "name": p["name"], "links": links.split("、") if links else []}
             for book, chapter, lesson, status, p, links in records if p.get("platformCode")}
    subjects = defaultdict(dict)
    books, edges, cross = [], [], []
    other_books, outside = {}, {}

    def on_book(doc, item, nodes, contexts):
        scope = doc["scope"]
        gid, subject = doc["graph_id"], scope["subject_name"]
        info = {**scope, "content_version": doc["content_version"], "path": archive_path(item)}
        if scope["school_stage"] != "初中":
            other_books[gid] = info
            return
        if not re.fullmatch(r"[\u4e00-\u9fffA-Za-z0-9_-]+", subject):
            raise ValueError(f"学科名不能作为文件名 {subject!r}")
        book = index_book(nodes, contexts, local)
        subjects[subject][gid] = book
        points = book["points"]
        books.append({**info, "count": len(points),
                      "projectBooks": sorted({p["project"]["book"] for p in points.values() if "project" in p})})
        for e in doc["edges"]:
            a, b = e["from_node"], e["to_node"]
            if a in points and b in points:
                edges.append(relation(e, a, b))

    def on_cross(doc, item):
        cross.extend((e, archive_path(item)) for e in doc["edges"])

    _, names, _, _, _ = audit(archive, set(), records, on_book=on_book, on_cross=on_cross)
    for e, path in cross:
        a, b = e["source"], e["target"]
        if a["graph_id"] in other_books and b["graph_id"] in other_books:
            continue
        if a["node_id"] not in names or b["node_id"] not in names:
            continue
        for end in (a, b):
            if end["graph_id"] in other_books:
                key = end["node_id"]
                outside[key] = {**other_books[end["graph_id"]], "name": names[key]}
        edges.append({**relation(e, a["node_id"], b["node_id"]), "path": path})

    books.sort(key=lambda b: (not b["projectBooks"], b["book_id"] != "math7a", b["subject_name"],
                              b["school_system"], b["edition"], b["grade"], b["volume"], b["book_id"]))
    flags, states, modes, labels = Counter(), Counter(), Counter(), set()
    for collection in subjects.values():
        for book in collection.values():
            for point in book["points"].values():
                flags.update(point["flags"])
                states[point.get("project", {}).get("status", "未收录")] += 1
                labels.update(point.get("project", {}).get("links", []))
            for chapter in book["chapters"]:
                for lesson in chapter["lessons"]:
                    modes[lesson["mode"]] += len(lesson["ids"])
    directory = {"source": source, "books": books, "flags": flags, "states": states, "locations": modes,
                 "projectRelations": project_links(records, labels)}
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out) as temp:
        stage = Path(temp)
        files = {f"分科/{subject}.json": content for subject, content in subjects.items()}
        files["关系.json"] = {"edges": edges, "outside": outside}
        files["目录.json"] = directory
        for name, content in files.items():
            dest = stage / name
            dest.parent.mkdir(exist_ok=True)
            dest.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        # 双击 HTML 时浏览器禁止 fetch 本地 JSON。只将压缩后的 Base64 放进普通脚本。
        bundle = json.dumps(files, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        encoded = base64.b64encode(gzip.compress(bundle, compresslevel=6, mtime=0)).decode("ascii")
        (stage / "离线数据.js").write_text(f'window.zhiqiData = "{encoded}";\n', encoding="ascii")
        del bundle, encoded
        validate(stage)
        for name in (*files, "离线数据.js"):
            (out / name).parent.mkdir(exist_ok=True)
            (stage / name).replace(out / name)
    print(f"初中 {len(subjects)} 科，{len(books)} 册，{sum(states.values())} 个概念，{len(edges)} 条概念关系")
    print(dict(states), dict(modes), dict(flags), sep="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path, default=HERE / "底库")
    args = parser.parse_args()
    build(args.archive, args.out)
