"""每次隐藏一个查询点的项目资料和全部跨科边，只用原始资料检索指定的旧对端。"""
import csv
import sqlite3
from contextlib import closing
from time import perf_counter

from 标准库 import HERE, OUT, open_db, read
from 检索 import 候选

阈值 = (1, 5, 8, 20)


def 核对样本(db, samples):
    if not isinstance(samples, list) or not samples:
        raise ValueError("样本必须是非空数组")
    points = {p["code"]: p for p in db.execute(
        "SELECT p.code,p.name,b.label FROM points p JOIN books b ON p.book=b.book "
        "WHERE p.status='已收录'")}
    edges = {r["id"]: {r["a"], r["b"]} for r in db.execute("SELECT id,a,b FROM direct")}
    seen = set()
    for i, item in enumerate(samples, 1):
        if (not isinstance(item, dict) or set(item) != {"edge", "source", "target", "reason"}
                or not all(isinstance(s, str) and s.strip() for s in item.values())):
            raise ValueError(f"第 {i} 条样本字段错误")
        k, a, b = item["edge"], item["source"], item["target"]
        if k not in edges or a not in points or b not in points:
            raise ValueError(f"{k} 关系未知或端点缺少已收录的初中底库资料")
        if edges[k] != {a, b} or points[a]["label"] == points[b]["label"]:
            raise ValueError(f"{k} 不是这两个端点之间的跨科关系")
        if seen.intersection((a, b)):
            raise ValueError(f"{k} 重复样本或端点复用")
        seen.update((a, b))
    return points


def 单点检索(db, code, limit):
    # 只在内存副本上修改。保留底库原名、描述、掌握要求和学科内先修。
    try:
        db.execute("UPDATE points SET point_id=NULL,content='',map_name='',project_book=NULL,"
                   "status='未收录',flags='' WHERE code=?", (code,))
        db.execute("DELETE FROM direct WHERE a=? OR b=?", (code, code))
        start = perf_counter()
        rows = 候选(db, [code], limit=limit)
        return [r["target"] for r in rows], (perf_counter() - start) * 1000
    finally:
        db.rollback()


def 保存(name, header, rows):
    with (OUT / name).open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def main():
    samples = read(HERE / "留出样本.json")
    results, summary = [], []
    with closing(sqlite3.connect(":memory:")) as db:
        with closing(open_db()) as src:
            src.backup(db)
        db.row_factory = sqlite3.Row
        points = 核对样本(db, samples)
        # 取全量候选，区分排在 20 名以后与根本没有被检索到。
        limit = db.execute("SELECT count(*) FROM points WHERE status='已收录'").fetchone()[0]
        for item in samples:
            a, b = item["source"], item["target"]
            targets, ms = 单点检索(db, a, limit)
            rank = targets.index(b) + 1 if b in targets else 0
            results.append((points[a]["label"], item["edge"], a, points[a]["name"],
                            points[b]["label"], b, points[b]["name"], item["reason"],
                            len(targets), rank, round(ms, 2)))
    for label in sorted({r[0] for r in results}) + ["合计"]:
        group = [r for r in results if label == "合计" or r[0] == label]
        hits = [sum(0 < r[-2] <= k for r in group) for k in 阈值]
        missed = [r[1] for r in group if not r[-2]]
        late = [r[1] for r in group if r[-2] > 阈值[-1]]
        summary.append([label, len(group), *(f"{h / len(group):.1%}" for h in hits),
                        len(missed), "、".join(missed), "、".join(late), round(sum(r[-1] for r in group), 2)])
    headings = ["起点学科", "样本数", *(f"前{k}名命中率" for k in 阈值),
                "未召回数", "未召回关系", "排在20名之后的关系", "检索毫秒"]
    保存("留出分科.csv", headings, summary)
    保存("留出逐例.csv", ["起点学科", "关系", "起点码", "起点", "目标学科", "目标码",
                       "目标", "关联任务", "候选数", "排名（0为未召回）", "检索毫秒"], results)
    print(" ".join(f"{k} {v}" for k, v in zip(headings[1:], summary[-1][1:])))


if __name__ == "__main__":
    main()
