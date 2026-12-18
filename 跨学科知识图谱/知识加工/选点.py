"""按底库分册和原课名，或原始码批量生成待审清单。"""
import argparse
import csv
import json
from contextlib import closing
from time import perf_counter

from 标准库 import OUT, open_db
from 检索 import 候选
from 审核 import history, pair, revisit


def select(db, codes, book, lesson):
    if lesson and not book:
        raise ValueError("按课选点须同时指定底库册号")
    if book:
        codes = list(codes) + [row[0] for row in db.execute(
            "SELECT code FROM points WHERE book=? AND (? IS NULL OR lesson=?) ORDER BY code",
            (book, lesson, lesson))]
    if not codes:
        raise ValueError("没有对应知识点，请核对底库册号、课名或平台码")
    return list(dict.fromkeys(codes))


def details(db, code):
    p = dict(db.execute("SELECT code,subject,book,chapter,lesson,name,section,mode,flags,"
                        "description,mastery,status,point_id,content FROM points WHERE code=?", (code,)).fetchone())
    p["prior"] = [dict(r) for r in db.execute(
        "SELECT a,evidence FROM links WHERE b=? AND kind='PREREQUISITE' ORDER BY a", (code,))]
    p["direct"] = [r[0] for r in db.execute("SELECT id FROM direct WHERE a=? OR b=?", (code, code))]
    return p


def prepare(db, codes, limit, recheck=False):
    if not codes or not isinstance(limit, int) or limit < 1:
        raise ValueError("需要至少一个起点和正整数上限")
    fresh, done = revisit(db, codes, history())
    skip = done | {pair(r["source"], r["target"]) for r in fresh}
    rows = fresh if recheck else fresh + 候选(db, codes, limit, skip=skip)
    targets = list(dict.fromkeys(codes + [r["target"] for r in rows]))
    return {"version": dict(db.execute("SELECT name,value FROM meta")),
            "codes": codes, "limit": limit, "recheck": recheck, "points": {i: details(db, i) for i in targets}, "candidates": rows}


def export(batch):
    # 原始描述和先修依据仅落在被忽略的本地目录。没有候选的起点仍保留在 JSON。
    (OUT / "待审.json").write_text(json.dumps(batch, ensure_ascii=False, indent=2) + "\n", "utf-8")
    draft = {k: batch[k] for k in ("version", "codes", "limit", "recheck")}
    draft.update(add=[], rels=[], checks=[], sourceNote="", update={},
                 decisions=[dict(source=r["source"], target=r["target"], decision="", note="")
                            for r in batch["candidates"]])
    template = OUT / "审核模板.json"
    template.write_text(json.dumps(draft, ensure_ascii=False, indent=2) + "\n", "utf-8")
    with (OUT / "候选.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        cols = ("subject", "book", "lesson", "code", "name", "status")
        writer.writerow([s + h for s in ("起点","对端") for h in
                         ("学科","册号","课名","编码","名称","状态")] + ["排序分","查找理由"])
        for row in batch["candidates"]:
            writer.writerow([batch["points"][row[t]][k] for t in ("source","target") for k in cols]
                            + [row["score"], "。".join(row["reasons"])])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("codes", nargs="*")
    parser.add_argument("--book", help="底库册号，如 bio7b")
    parser.add_argument("--lesson", help="底库课名，完整匹配")
    parser.add_argument("--limit", type=int, default=8)
    parser.add_argument("--recheck", action="store_true", help="只复核材料变化的已审配对")
    args = parser.parse_args()
    with closing(open_db()) as db:
        codes = select(db, args.codes, args.book, args.lesson)
        start = perf_counter()
        batch = prepare(db, codes, args.limit, args.recheck)
        export(batch)
        print(len(codes), "个起点，", len(batch["candidates"]), "对候选，耗时",
              round(perf_counter() - start, 2), "秒。见本地/待审.json 和 候选.csv")
