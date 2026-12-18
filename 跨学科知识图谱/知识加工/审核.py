"""候选不直接写入教材。保存逐对取舍，并在两端材料改变时重新提示。"""
import hashlib
import json
from collections import Counter

from 标准库 import HERE, read

ARCHIVE = HERE / "审核记录"


def pair(a, b):
    return tuple(sorted((a, b)))


def signature(db, a, b):
    digest = hashlib.sha256()
    for code in pair(a, b):
        row = db.execute(
            "SELECT p.code,p.subject,p.book,p.chapter,p.lesson,p.name,p.description,p.mastery,"
            "p.content,p.status,p.section,b.version FROM points p LEFT JOIN books b ON p.book=b.book "
            "WHERE p.code=?", (code,)).fetchone()
        if row is None:
            raise ValueError(f"未找到来源 {code}")
        digest.update(json.dumps(tuple(row)).encode())
    return digest.hexdigest()


def history(folder=ARCHIVE):
    latest = {}
    for path in sorted(folder.glob("*.json")):
        for row in read(path)["decisions"]:
            latest[pair(row["source"], row["target"])] = row
    return latest


def revisit(db, codes, records):
    """变更对端即使本次排名靠后，也要重新检查。"""
    fresh, done = [], set()
    codes = set(codes)
    for key, row in records.items():
        if not codes.intersection(key):
            continue
        if row["decision"] == "采纳":
            continue  # 已入图的端点由正式关系核验
        if signature(db, *key) != row["fingerprint"]:
            a, b = key if key[0] in codes else key[::-1]
            found = db.execute("SELECT 1 FROM direct WHERE (a=? AND b=?) OR (a=? AND b=?)",
                               (a, b, b, a)).fetchone()
            if not found:
                fresh.append(dict(source=a, target=b, score=None,
                                  reasons=["材料已变，回查原判断", row["decision"], row["note"]]))
        else:
            done.add(key)
    return fresh, done


def screen(db, batch, rows, old, additions):
    """校验检索结果与独立补查。复用边可指向更精确的知识点。"""
    required = {pair(r["source"], r["target"]) for r in batch["candidates"]}
    covered, approved = set(), set()
    for row in rows:
        a, b = row["source"], row["target"]
        key = pair(a, b)
        if key in covered or not set(key).intersection(batch["codes"]):
            raise ValueError(f"重复或未涉及本批 {key}")
        if batch.get("recheck") and key not in required:
            raise ValueError(f"复核模式不能添加未审过的端点 {key}")
        covered.add(key)
        info = list(db.execute("SELECT subject FROM points WHERE code IN (?,?)", key))
        if len(info) != 2 or info[0][0] == info[1][0]:
            raise ValueError(f"无效跨科端点 {key}")
        decision, edge = row["decision"], row.get("edge")
        if not row["note"].strip():
            raise ValueError(f"缺少取舍依据 {key}")
        if decision == "采纳":
            if edge in approved or additions.get(edge) != key:
                raise ValueError(f"{edge} 与批准的端点不符")
            approved.add(edge)
        elif decision == "复用":
            if edge not in old:
                raise ValueError(f"复用关系不存在 {edge}")
        elif decision not in ("待核", "排除") or edge:
            raise ValueError(f"无效结论或误发关系 {key}")
        row["origin"] = "变更复核" if batch.get("recheck") else ("检索" if key in required else "独立补查")
        row["fingerprint"] = signature(db, a, b)
    if required - covered or approved != additions.keys():
        raise ValueError(f"漏审 {required - covered}，未批准 {additions.keys() - approved}")
    print("审核结果", dict(Counter(r["decision"] for r in rows)))
