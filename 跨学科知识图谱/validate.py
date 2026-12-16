"""在发布前检查图谱与更新历史的引用。教材内容和方法方向仍需人工核对。"""
import json
from datetime import datetime
from graphlib import TopologicalSorter
from pathlib import Path


def check(condition, message):
    if not condition:
        raise ValueError(message)


def index(items, kind):
    result = {}
    for item in items:
        key = item["id"]
        check(key and key not in result, f"{kind}编号缺失或重复 {key}")
        result[key] = item
    return result


def validate(curriculum, graph):
    subjects = index(graph["subjects"], "学科")
    groups = index(graph["groups"], "主题")
    relations = index(graph["relations"], "关系")
    paths = index(curriculum["paths"], "学习路径")
    books = index(curriculum["books"], "教材")
    points, codes, nodes, ends = {}, set(), {}, {}
    prerequisites = TopologicalSorter()
    for book in books.values():
        subject = book["subject"]
        check(subject in subjects, f"未知学科 {subject}")
        chapters = set()
        for chapter in book["chapters"]:
            number = chapter["number"]
            check(number not in chapters, f"{book['id']} 重复章节 {number}")
            chapters.add(number)
            for lesson in index(chapter["lessons"], "课时").values():
                check(set(lesson.get("reviewPaths", [])) <= paths.keys(), f"{lesson['id']} 复习路径失效")
                for point in lesson["points"]:
                    key = point["id"]
                    check(key and key not in points, f"知识点编号缺失或重复 {key}")
                    check(point["name"] and point["source"], f"{key} 缺名称或来源")
                    points[key] = subject
                    if code := point.get("platformCode"):
                        check(code not in codes, f"重复平台码 {code}")
                        codes.add(code)
                    check(not ("prerequisites" in point and "prerequisite" in point), f"{key} 重复先修字段")
                    deps = [point["prerequisite"]] if "prerequisite" in point else point.get("prerequisites", [])
                    check(len(deps) == len(set(deps)), f"{key} 重复先修")
                    prerequisites.add(key, *deps)
    for key in prerequisites.static_order():
        check(key in points, f"未知先修 {key}")

    for key, relation in relations.items():
        check(relation["group"] in groups and relation["explanation"] and relation["evidence"], f"{key} 主题或依据缺失")
        if relation["type"] == "工具迁移":
            check(relation.get("toolFrom") in ("a", "b"), f"{key} 迁移方向失效")
        else:
            check("toolFrom" not in relation, f"{key} 无向关系多出方向")
        check(relation["a"]["subject"] != relation["b"]["subject"], f"{key} 两端学科相同")
        pair = []
        for side in ("a", "b"):
            end = relation[side]
            subject = end["subject"]
            check(subject in subjects, f"{key} 未知学科 {subject}")
            if "pointId" in end:
                pid = end["pointId"]
                check(points.get(pid) == subject and "nodeId" not in end, f"{key} 教材引用失效 {pid}")
            else:
                check(end["source"] and end["point"], f"{key} 缺名称或出处")
                pid = end.get("nodeId", key + "-" + side)
                identity = subject, end["point"]
                check(pid not in points and nodes.setdefault(pid, identity) == identity, f"{key} 节点冲突 {pid}")
            pair.append(pid)
        ends[key] = pair
    starts = set()
    for item in graph["starters"]:
        key = item["relation"]
        check(key in relations and key not in starts, f"探索问题引用失效或重复 {key}")
        check(item["title"].strip() and item["start"] in ("a", "b"), f"探索问题缺题目或起点 {key}")
        starts.add(key)
    for key, path in paths.items():
        check(path["relation"] in relations and set(path["points"]) <= points.keys(), f"{key} 路径引用失效")
    for walk in graph["walks"]:
        ids = walk["relations"]
        check(bool(ids) and set(ids) <= ends.keys(), f"组合路径引用失效 {ids}")
        reachable = set(ends[ids[0]])
        for key in ids[1:]:
            a, b = ends[key]
            reachable = {y for x, y in ((a, b), (b, a)) if x in reachable}
            check(reachable, f"{ids} 在 {key} 断开")
    print(f"{len(books)} 册，{len(points)} 个知识点，{len(relations)} 条关系，"
          f"{len(paths)} 条学习路径，{len(graph['walks'])} 条组合路径，引用校验通过")


def validate_updates(updates, graph):
    relations = {r["id"] for r in graph["relations"]}
    previous = datetime.max
    for entry in updates:
        time = datetime.strptime(entry["time"], "%Y-%m-%d %H:%M")
        check(time < previous, f"更新历史须按时间倒序排列，检查 {time}")
        previous = time
        check(entry["title"].strip() and entry["content"].strip(), f"{time} 缺更新说明")
        if "relation" in entry or "example" in entry:
            check(entry.get("relation") in relations and entry.get("example", "").strip(), f"{time} 示例链接失效")
    print(f"{len(updates)} 条更新记录，时间和示例校验通过")


if __name__ == "__main__":
    data = Path(__file__).resolve().parent / "data"
    graph = json.loads((data / "relations.json").read_text("utf-8"))
    validate(json.loads((data / "curriculum.json").read_text("utf-8")), graph)
    validate_updates(json.loads((data / "updates.json").read_text("utf-8")), graph)
