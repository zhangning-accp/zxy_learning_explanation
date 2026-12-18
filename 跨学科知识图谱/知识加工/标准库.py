"""从本机底库和正式网页数据重建只读检索库。审核记录另存，不依赖缓存。"""
import csv
import hashlib
import json
import os
import sqlite3
import sys
import tempfile
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
DATA = SITE / "data"
SOURCE = SITE.parent / "图谱资料" / "智启1214" / "底库"
OUT = HERE / "本地"
DB = OUT / "加工.sqlite"
sys.path.insert(0, str(SITE))
from validate import validate, validate_updates

SCHEMA = """
CREATE TABLE books(book TEXT PRIMARY KEY, subject TEXT, label TEXT, edition TEXT,
    grade TEXT, volume TEXT, system TEXT, version TEXT, path TEXT);
CREATE TABLE points(code TEXT PRIMARY KEY, subject TEXT, book TEXT, chapter TEXT,
    lesson TEXT, name TEXT, description TEXT, mastery TEXT, point_id TEXT UNIQUE,
    content TEXT, map_name TEXT, status TEXT, section TEXT, mode TEXT, flags TEXT,
    project_book TEXT, canonical TEXT);
CREATE TABLE links(a TEXT, b TEXT, kind TEXT, evidence TEXT);
CREATE TABLE direct(id TEXT PRIMARY KEY, a TEXT, b TEXT, question TEXT,
    explanation TEXT, kind TEXT, provider TEXT);
CREATE TABLE meta(name TEXT PRIMARY KEY, value TEXT);
CREATE INDEX by_book ON points(book,chapter,lesson);
CREATE INDEX by_status ON points(status);
CREATE INDEX by_target ON links(b);
CREATE UNIQUE INDEX no_duplicate ON direct(min(a,b),max(a,b));
CREATE VIEW isolated AS SELECT * FROM points p WHERE point_id IS NOT NULL
    AND code NOT IN (SELECT a FROM direct WHERE b IS NOT NULL AND a IS NOT NULL
    UNION SELECT b FROM direct WHERE a IS NOT NULL AND b IS NOT NULL);
CREATE VIEW duplicates AS SELECT subject, canonical, count(*) AS n, group_concat(code) AS codes
    FROM points GROUP BY subject, canonical HAVING count(*) > 1;
CREATE VIEW progress AS
 SELECT b.label AS 学科,b.book AS 分册,b.system AS 学制,b.edition AS 版本,
    b.grade AS 年级,b.volume AS 册别,count(*) AS 总数,
    sum(p.status='已收录') AS 已收录,sum(p.status='待核') AS 待核,
    sum(p.status='未收录') AS 未收录,sum(i.code IS NOT NULL) AS 已收未直连
 FROM books b JOIN points p ON p.book=b.book LEFT JOIN isolated i ON i.code=p.code
 GROUP BY b.book;
"""


def read(path):
    return json.loads(path.read_text("utf-8-sig"))


def normalized(name):
    return "".join(unicodedata.normalize("NFKC", name).casefold().split())


def export_csv(path, cursor):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow([col[0] for col in cursor.description])
        writer.writerows(cursor)


def fingerprint(data=DATA):
    h = hashlib.sha256()
    for name in ("curriculum", "relations"):
        h.update(json.dumps(read(data / (name + ".json")), sort_keys=True).encode())
    return h.hexdigest()


def open_db(path=DB):
    if not path.is_file():
        raise ValueError("尚未创建标准库，请先运行 标准库.py")
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    if db.execute("SELECT value FROM meta WHERE name='正式数据'").fetchone()[0] != fingerprint():
        db.close()
        raise ValueError("正式图谱已变化，请先重新运行 标准库.py")
    return db


def build(db, source=SOURCE, data=DATA):
    catalog = read(source / "目录.json")
    curriculum, graph, updates = [read(data / (name + ".json"))
                                  for name in ("curriculum", "relations", "updates")]
    validate(curriculum, graph)
    validate_updates(updates, graph)
    db.executescript(SCHEMA)
    db.executemany("INSERT INTO meta VALUES (?,?)", [
        ("原包", catalog["source"]["sha256"]), ("正式数据", fingerprint(data))])
    subjects = {s["name"]: s["id"] for s in graph["subjects"]}
    subjects.update({"道德与法治": "mor", "心理": "psy", "艺术影视": "film"})
    books = {b["book_id"]: b for b in catalog["books"]}
    records, pending, ids = {}, set(), {}
    for book in curriculum["books"]:
        for chapter in book["chapters"]:
            for lesson in chapter["lessons"]:
                for point in lesson["points"]:
                    code = point.get("platformCode") or "local:" + point["id"]
                    records[code] = book, chapter, lesson, point
                    ids[point["id"]] = code
                pending.update(p["platformCode"] for p in lesson.get("pendingRecords", []))
    if pending & records.keys():
        raise ValueError("待核记录与已收录记录重叠")
    used = set()

    def add(code, subject, bid, chapter, lesson, mode, raw):
        item = records.get(code)
        if item and item[0]["subject"] != subject:
            raise ValueError(f"{code} 底库与项目学科冲突")
        p = item[3] if item else {}
        status = "已收录" if item else "待核" if code in pending else "未收录"
        db.execute("INSERT INTO points VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            code, subject, bid, chapter, lesson, raw["name"], raw.get("description", ""),
            raw.get("mastery_indicator", ""), p.get("id"), p.get("content", ""),
            p.get("mapName", ""), status, raw.get("section_code", ""), mode,
            "、".join(raw.get("flags", [])), item[0]["id"] if item else None, normalized(raw["name"])))
        used.add(code)

    for label in sorted({b["subject_name"] for b in books.values()}):
        subject = subjects[label]
        for bid, part in read(source / "分科" / (label + ".json")).items():
            b = books[bid]
            if b["subject_name"] != label or len(part["points"]) != b["count"]:
                raise ValueError(f"{bid} 分册清单不一致")
            db.execute("INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?)", (
                bid, subject, label, b["edition"], b["grade"], b["volume"],
                b["school_system"], b["content_version"], b["path"]))
            for chapter in part["chapters"]:
                for lesson in chapter["lessons"]:
                    for code in lesson["ids"]:
                        add(code, subject, bid, chapter["title"], lesson["title"],
                            lesson["mode"], part["points"][code])
    if len(used) != sum(b["count"] for b in books.values()) or pending - used:
        raise ValueError("源点总量或待核记录与底库不符")
    for code in sorted(records.keys() - used):
        b, ch, lesson, p = records[code]
        add(code, b["subject"], None, ch["name"] or ch["number"], lesson["name"], "册外", p)
    db.executemany("INSERT INTO links VALUES (?,?,?,?)",
        ((e["from"], e["to"], e["type"], e["evidence"]) for e in read(source / "关系.json")["edges"]))
    for edge in graph["relations"]:
        a, b = [ids.get(edge[t].get("pointId")) for t in "ab"]
        db.execute("INSERT INTO direct VALUES (?,?,?,?,?,?,?)", (edge["id"], a, b,
            edge["question"], edge["explanation"], edge["type"], edge.get("toolFrom")))


def main():
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT) as folder:
        new = Path(folder) / DB.name
        db = sqlite3.connect(new)
        try:
            with db:
                build(db)
            export_csv(new.with_name("分册进度.csv"), db.execute(
                "SELECT * FROM progress ORDER BY 已收录>0 DESC,学科,分册"))
            export_csv(new.with_name("待核同名.csv"), db.execute(
                "SELECT * FROM duplicates ORDER BY n DESC,subject,canonical"))
            export_csv(new.with_name("未直连.csv"), db.execute(
                "SELECT subject,code,point_id,book,chapter,lesson,name FROM isolated ORDER BY subject,code"))
            print("已涉及分册、总记录、已收、待核、未收、已收未直连",
                  db.execute("SELECT count(*),sum(总数),sum(已收录),sum(待核),sum(未收录),"
                             "sum(已收未直连) FROM progress WHERE 已收录>0").fetchone())
            print("全图未直连", db.execute("SELECT count(*) FROM isolated").fetchone()[0])
        finally:
            db.close()
        for file in Path(folder).iterdir():
            os.replace(file, OUT / file.name)


if __name__ == "__main__":
    main()
