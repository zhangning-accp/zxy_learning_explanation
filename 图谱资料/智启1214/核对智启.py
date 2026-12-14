"""只读核对智启分册图谱与本地教材。仅在指定目录导出核对表。"""
import argparse
import csv
import json
from collections import Counter, defaultdict
from graphlib import TopologicalSorter
from pathlib import Path
from zipfile import ZipFile


DATA = Path(__file__).resolve().parents[2] / "跨学科知识图谱" / "data"


def project():
    curriculum = json.loads((DATA / "curriculum.json").read_text(encoding="utf-8"))
    graph = json.loads((DATA / "relations.json").read_text(encoding="utf-8"))
    links = defaultdict(list)
    for edge in graph["relations"]:
        for side in ("a", "b"):
            if "pointId" in edge[side]:
                links[edge[side]["pointId"]].append(edge["id"])
    for book in curriculum["books"]:
        for chapter in book["chapters"]:
            for lesson in chapter["lessons"]:
                for field, status in (("points", "已收录"), ("pendingRecords", "待核")):
                    for p in lesson.get(field, []):
                        yield (book["id"], chapter["number"], lesson["name"], status,
                               p, "、".join(links[p.get("id")]))


def location(node, contexts):
    props = node["properties"]
    if props.get("lesson"):
        fields = props.get("lesson_code", "") + props["lesson"]
        multi = ";" in fields or "；" in fields
        return ("多课号或多课名" if multi else "课时字段"), props["lesson"]
    choices = contexts[node["id"]]
    if not choices:
        return "无定位", ""
    return ("活动线索" if len(choices) == 1 else "多处活动"), " | ".join(sorted(choices))


def audit(archive, selected, local, *, on_book=None, on_cross=None):
    needed = {p["platformCode"] for *_, p, links in local if p.get("platformCode")}
    scopes, owners, names, locations = {}, {}, {}, {}
    books, candidates, external = [], [], []
    kinds, internal, cross = Counter(), Counter(), Counter()
    incoming = defaultdict(dict)
    edge_ids = set()
    sets = 0
    with ZipFile(archive) as z:
        for item in z.infolist():
            if item.filename.startswith("__MACOSX/") or not item.filename.endswith(".json"):
                continue
            doc = json.loads(z.read(item))
            for edge in doc["edges"]:
                if edge["id"] in edge_ids:
                    raise ValueError(f"关系编号重复 {edge['id']}")
                edge_ids.add(edge["id"])
            if doc["contract_version"] == "zhiqi-subject-cross-relations-v2":
                sets += 1
                external.extend(doc["edges"])
                if on_cross:
                    on_cross(doc, item)
                continue
            if doc["contract_version"] != "zhiqi-subject-book-graph-v2":
                raise ValueError(f"未知文件类型 {item.filename}")
            gid, s = doc["graph_id"], doc["scope"]
            if gid in scopes or s["book_id"] != gid:
                raise ValueError(f"分册编号异常 {gid}")
            scopes[gid] = s
            nodes = {n["id"]: n for n in doc["nodes"]}
            if len(nodes) != len(doc["nodes"]) or any(k in owners for k in nodes):
                raise ValueError(f"节点编号重复，需分册消歧 {gid}")
            owners.update(dict.fromkeys(nodes, gid))
            kinds.update(n["node_kind"] for n in nodes.values())
            contexts = defaultdict(set)
            for edge in doc["edges"]:
                a, b, kind = edge["from_node"], edge["to_node"], edge["type"]
                if a not in nodes or b not in nodes:
                    raise ValueError(f"册内引用失效 {gid} {edge['id']}")
                internal[kind] += 1
                if kind == "HAS_EXPERIENCE":
                    context = nodes[b]["properties"].get("context")
                    if context:
                        contexts[a].add(context)
                if kind == "PREREQUISITE":
                    incoming[b][a] = edge
            for segment in doc.get("segments", []):
                if segment["owner_node_id"] not in nodes:
                    raise ValueError(f"片段归属失效 {gid} {segment['id']}")
            counts = Counter()
            concepts = 0
            for code, node in nodes.items():
                if node["node_kind"] != "Concept":
                    continue
                concepts += 1
                name, props = node["name"], node["properties"]
                names[code] = name
                mode, where = location(node, contexts)
                counts[mode] += 1
                if props.get("description") in (name, "本知识点的学习目标为：" + name):
                    counts["复述"] += 1
                chapter = props.get("chapter_code", "")
                if code in needed:
                    locations[code] = (gid, chapter, mode, where)
                if gid in selected or f"{gid}:{chapter}" in selected:
                    candidates.append([gid, chapter, mode, where, code, name, props.get("section_code", "")])
            if on_book:
                on_book(doc, item, nodes, contexts)
            books.append([s["subject_name"], s["school_stage"], s.get("school_system"), s["edition"],
                          s["grade"], s["volume"], s.get("curriculum_standard"), gid, doc["content_version"],
                          len(nodes), len(doc["edges"]), concepts,
                          *[counts[k] for k in ("课时字段", "多课号或多课名", "活动线索", "多处活动", "无定位", "复述")]])

    other = 0
    for edge in external:
        for end in (edge["source"], edge["target"]):
            if owners.get(end["node_id"]) != end["graph_id"]:
                raise ValueError(f"跨册引用失效 {edge['id']}")
        a, b = edge["source"]["node_id"], edge["target"]["node_id"]
        other += scopes[owners[a]]["subject_name"] != scopes[owners[b]]["subject_name"]
        cross[edge["type"]] += 1
        if edge["type"] == "PREREQUISITE":
            incoming[b][a] = edge
    TopologicalSorter(incoming).prepare()
    print(f"{len(books)} 册，{len(set(b[0] for b in books))} 科，{sum(kinds.values())} 个节点", kinds)
    print(f"册内 {sum(internal.values())} 条，{sets} 份跨册文件共 {len(external)} 条，其中跨学科 {other} 条", cross)
    return sorted(books), names, locations, incoming, candidates


def compare(local, names, locations, incoming):
    matched, differences = [], []
    codes = {p["id"]: p.get("platformCode") for *_, p, links in local if "id" in p}
    present = {code for code in codes.values() if code}
    for book, number, lesson, status, p, links in local:
        code = p.get("platformCode")
        gid, chapter, mode, where = locations.get(code, ("", "", "", ""))
        if not code:
            result = "无独立平台码"
        elif not gid:
            result = "未匹配"
        else:
            result = "同名" if p["name"] == names[code] else "名称有差异"
        matched.append([book, number, lesson, status, p.get("id"), p["name"], links, code,
                        result, names.get(code), gid, chapter, mode, where])
        if status == "待核" or not gid:
            continue
        deps = [p["prerequisite"]] if "prerequisite" in p else p.get("prerequisites", [])
        old = {codes[pid] for pid in deps}
        for src in sorted(old ^ incoming[code].keys(), key=str):
            edge = incoming[code].get(src, {})
            evidence = edge.get("properties", {}).get("evidence", "")
            differences.append(["仅项目" if src in old else "仅压缩包", src, names.get(src),
                                "已收录" if src in present else "未收录", code, names[code],
                                edge.get("id"), evidence.split("教材定位")[0].split("依据：")[0][:100]])
    return matched, differences


def write(folder, name, header, rows):
    def cell(value):
        if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
        return value

    with (folder / name).open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(header.split())
        writer.writerows([cell(v) for v in row] for row in rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path, required=True, help="核对表目录")
    parser.add_argument("--book", action="append", default=[], help="可重复指定分册ID或分册ID:章码")
    args = parser.parse_args()
    local = list(project())
    books, names, locations, incoming, candidates = audit(args.archive, set(args.book), local)
    matched, differences = compare(local, names, locations, incoming)
    print("项目核对", Counter((row[3], row[8]) for row in matched), "先修差异", len(differences))
    book_ids = defaultdict(set)
    for row in matched:
        if row[10]:
            book_ids[row[10]].add(row[0])
    state = {p["platformCode"]: status for *_, status, p, links in local if p.get("platformCode")}
    folder = args.out
    folder.mkdir(parents=True, exist_ok=True)
    write(folder, "分册清单.csv",
          "学科 学段 学制 版本 年级 册别 课标 图谱ID 内容版本 节点 册内关系 概念 课时字段 多课号或多课名 活动线索 多处活动 无定位 描述重复名称 项目册号",
          [row + ["、".join(sorted(book_ids[row[7]]))] for row in books])
    write(folder, "已有点对照.csv",
          "项目册号 项目章 项目课时 状态 项目ID 项目名称 关联关系 平台码 名称核对 包内名称 图谱ID 包内章码 定位方式 包内课时或活动", matched)
    write(folder, "先修差异.csv", "差异 前置码 前置名称 前置收录情况 后续码 后续名称 关系ID 智启依据摘录", differences)
    if args.book:
        write(folder, "选章核对.csv", "图谱ID 包内章码 定位方式 包内课时或活动 平台码 名称 段码 项目状态 包内前置码",
              [row + [state.get(row[4], "未收录"), "、".join(sorted(incoming[row[4]]))] for row in candidates])


if __name__ == "__main__":
    main()
