"""不用原始包也能核验已发布的审核批次和评估样本。"""
import unittest
import sqlite3
import tempfile
from pathlib import Path
from unittest.mock import patch

from 标准库 import DATA, HERE, SCHEMA, read
from 审核 import ARCHIVE, history, pair
from 试接 import points, trial


class PublishedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ids = points(read(DATA / "curriculum.json"))
        cls.edges = {e["id"]: e for e in read(DATA / "relations.json")["relations"]}

    def endpoints(self, key):
        edge = self.edges[key]
        return pair(*(self.ids[edge[t]["pointId"]] for t in "ab"))

    def test_reviewed_edges(self):
        approved = set()
        notes = set()
        for path in ARCHIVE.glob("*.json"):
            batch = read(path)
            keys = set()
            for item in batch["decisions"]:
                a, b = item["source"], item["target"]
                key = pair(a, b)
                self.assertNotIn(key, keys)
                keys.add(key)
                self.assertTrue(item["note"].strip())
                self.assertIn(item["decision"], ("复用", "采纳", "待核", "排除"))
                if item["decision"] == "采纳":
                    self.assertEqual(key, self.endpoints(item["edge"]))
                    self.assertTrue(batch["evidence"][item["edge"]].strip())
                    approved.add(item["edge"])
                elif item["decision"] == "复用":
                    self.assertIn(item["edge"], self.edges)
                else:
                    self.assertFalse(item.get("edge"))
            notes.update(batch["evidence"])
        self.assertTrue(approved)
        self.assertEqual(approved, notes)
        self.assertTrue(history())

    def test_samples(self):
        used = set()
        for item in read(HERE / "留出样本.json"):
            key = pair(item["source"], item["target"])
            self.assertEqual(self.endpoints(item["edge"]), key)
            self.assertFalse(used.intersection(key))
            used.update(key)
        self.assertTrue(used)

    def test_decision_without_publication(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript(SCHEMA)
        db.executemany("INSERT INTO points(code,subject) VALUES(?,?)", [("a","math"),("b","art")])
        batch = dict(codes=["a"], limit=8, recheck=False, version={},
                     candidates=[{"source":"a","target":"b"}])
        draft = dict(batch, add=[], checks=[], rels=[], sourceNote="", update={},
                     decisions=[dict(source="a", target="b", decision="待核", note="缺原始版次")])
        with tempfile.TemporaryDirectory() as folder, patch("试接.prepare",return_value=batch):
            out = Path(folder) / "预览"
            trial(db, draft, out)
            self.assertEqual([p.name for p in out.iterdir()], ["审核.json"])
