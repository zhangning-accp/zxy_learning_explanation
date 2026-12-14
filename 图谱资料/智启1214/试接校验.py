"""核对已转正的首批智启样例，确保教材、关系方向和路径都能在当前图谱中找到。"""
import json
import runpy
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1] / "跨学科知识图谱"


def read(file):
    return json.loads(file.read_text(encoding="utf-8"))


def main():
    data = PROJECT / "data"
    curriculum = read(data / "curriculum.json")
    graph = read(data / "relations.json")
    sample = read(HERE / "试接样例.json")
    points = {p["id"]: (b["id"], h["number"], l["id"], p["platformCode"])
              for b in curriculum["books"] for h in b["chapters"]
              for l in h["lessons"] for p in l["points"] if p.get("platformCode")}
    for book in sample["books"]:
        for chapter in book["chapters"]:
            for lesson in chapter["lessons"]:
                for p in lesson["points"]:
                    expected = (book["id"], chapter["number"], lesson["id"], p["platformCode"])
                    if points.get(p["id"]) != expected:
                        raise ValueError(f"试接记录未在原课时找到 {p['id']}")

    ids = {"K4": "K4", "trial-temperature": "K69", "trial-ocean": "K70", "trial-respiration": "K71"}
    relations = {r["id"]: r for r in graph["relations"]}
    for edge in sample["relations"]:
        current = relations[ids[edge["id"]]]
        if any(current.get(k) != edge.get(k) for k in ("a", "b", "type", "toolFrom")):
            raise ValueError(f"关系端点、类型或方向已改变 {current['id']}")
    walks = [w["relations"] for w in graph["walks"]]
    for walk in sample["walks"]:
        mapped = [ids.get(key, key) for key in walk["relations"]]
        if mapped not in walks and mapped[::-1] not in walks:
            raise ValueError(f"试接路径未找到 {mapped}")
    checks = runpy.run_path(str(PROJECT / "validate.py"))
    checks["validate"](curriculum, graph)
    checks["validate_updates"](read(data / "updates.json"), graph)


if __name__ == "__main__":
    main()
