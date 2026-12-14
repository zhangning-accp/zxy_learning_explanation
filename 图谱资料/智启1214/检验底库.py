"""只读检查智启 1214 初中快照。可传入底库目录，默认读取同级的底库。"""
import argparse
import base64
import gzip
import json
from collections import Counter
from graphlib import TopologicalSorter
from pathlib import Path

from 核对智启 import project


def check(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def validate(root):
    script = (root / "离线数据.js").read_text(encoding="ascii").strip()
    prefix = 'window.zhiqiData = "'
    check(script.startswith(prefix) and script.endswith('";'), "离线数据脚本格式异常")
    bundle = json.loads(gzip.decompress(base64.b64decode(script[len(prefix):-2], validate=True)))
    catalog = read(root / "目录.json")
    check(bundle.pop("目录.json") == catalog, "离线目录与 JSON 不一致")
    digest = "cab27dd4e3b55394fe8748b5f1e6ff791c8e91f1530d53ab5d8f889f991cb14c"
    check(catalog["source"]["sha256"] == digest, "来源不是已核对的 1214 快照")
    books = {b["book_id"]: b for b in catalog["books"]}
    check(len(books) == len(catalog["books"]) == 346, "目录应有 346 个唯一册号")
    subjects = {b["subject_name"] for b in books.values()}
    check(len(subjects) == 16, "初中应有 16 个学科")
    points, owners = {}, {}
    systems, statuses, flags, locations = Counter(), Counter(), Counter(), Counter()
    for subject in sorted(subjects):
        data = read(root / "分科" / f"{subject}.json")
        check(bundle.pop(f"分科/{subject}.json") == data, f"{subject} 离线数据与 JSON 不一致")
        expected = {k for k, b in books.items() if b["subject_name"] == subject}
        check(data.keys() == expected, f"{subject} 分册与目录不一致 {data.keys() ^ expected}")
        for key, book in data.items():
            meta, items = books[key], book["points"]
            check(meta["school_stage"] == "初中", f"{key} 学段错误")
            check(len(items) == meta["count"], f"{key} 概念数与目录不符")
            ids = [code for chapter in book["chapters"] for lesson in chapter["lessons"]
                   for code in lesson["ids"]]
            check(Counter(ids) == Counter(items.keys()), f"{key} 课时下有重复、遗漏或未知编号")
            for chapter in book["chapters"]:
                for lesson in chapter["lessons"]:
                    locations[lesson["mode"]] += len(lesson["ids"])
            check(not owners.keys() & items.keys(), f"{key} 存在跨册重复编号")
            systems[meta["school_system"]] += len(items)
            for code, point in items.items():
                flags.update(point["flags"])
                if point.get("project"):
                    statuses[point["project"]["status"]] += 1
                else:
                    statuses["未收录"] += 1
                owners[code] = key
            points.update(items)
    check(systems == {"六三制": 44874, "五四制": 14945}, f"学制概念数异常 {systems}")
    check(statuses == catalog["states"] and flags == catalog["flags"], "项目状态或质量标记计数异常")
    check(locations == catalog["locations"] and locations == {
        "课时字段": 3704, "多课号或多课名": 2877, "活动线索": 47048, "多处活动": 863, "无定位": 5327},
        "课时定位类型或计数异常")
    expected = {p["platformCode"]: (status, p.get("id"), links)
                for *_, status, p, links in project() if p.get("platformCode") in owners}
    matched = {key: (v["project"]["status"], v["project"]["id"], "、".join(v["project"]["links"]))
               for key, v in points.items() if "project" in v}
    check(expected == matched, "正式图谱对应记录已变化，请重新生成底库")
    for key, point in points.items():
        for label in point.get("project", {}).get("links", []):
            edge = catalog["projectRelations"][label]
            check(key in (edge["a"]["code"], edge["b"]["code"]), f"{label} 项目端点不匹配")
    check(points.get("ZJY-1042-221", {}).get("name") == "土壤研究的证据报告", "遗漏仅关联教法的概念")
    check("课号跨章" in points["C-MATH7A-40175"]["flags"], "数学多章混入未标记")

    graph = read(root / "关系.json")
    check(bundle.pop("关系.json") == graph and not bundle, "离线关系或文件清单不一致")
    edges, outside = graph["edges"], graph["outside"]
    check(len(outside) == 42 and not outside.keys() & owners.keys(), "跨学段外部端点异常")
    check(len({e["id"] for e in edges}) == len(edges), "关系编号重复")
    counts, types, external = Counter(), Counter(), set()
    deps = TopologicalSorter()
    samples = {
        ("C-MATH7A-40136", "C-MATH7B-40580", "PREREQUISITE"),
        ("C-MATH7A-40136", "C-MATH7B-40580", "TRANSFERS_FROM"),
        ("C-BIO7A-006", "C-BIO7B-012", "PREREQUISITE"),
        ("C-BIO7A-011", "C-BIO7B-012", "PREREQUISITE"),
        ("ZJY-1479-007", "ZJY-1472-012", "PREREQUISITE"),
    }
    for edge in edges:
        a, b, kind = edge["from"], edge["to"], edge["type"]
        check((a in owners or a in outside) and b in owners, f"{edge['id']} 端点失效 {a} → {b}")
        if a in outside:
            external.add(a)
            counts["跨学段"] += 1
        else:
            counts["册内" if owners[a] == owners[b] else "跨册"] += 1
        if kind == "PREREQUISITE":
            deps.add(b, a)
        types[kind] += 1
        samples.discard((a, b, kind))
    deps.prepare()
    check(not samples, f"缺少代表性关系 {samples}")
    check(external == outside.keys(), "存在未引用的外部端点")
    check(counts == {"册内": 16124, "跨册": 847, "跨学段": 45}, f"关系范围异常 {counts}")
    check(types == dict(PREREQUISITE=5198, TRANSFERS_FROM=361, APPLIES_TO=6771,
                        CONTAINS=4260, CONFUSED_WITH=322, ANALOGOUS_TO=102, VARIES_AS=2),
          f"关系类型计数异常 {types}")
    print(f"1214 快照校验通过，{len(books)} 册，{len(points)} 个概念，{len(edges)} 条关系。")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, nargs="?", default=Path(__file__).resolve().parent / "底库")
    validate(parser.parse_args().root)
