"""只用内存小样本，防止正式关系或其他版本的未收录点混入候选。"""
import sqlite3
import unittest

from 检索 import 候选


class 检索测试(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE points (
                code TEXT PRIMARY KEY, subject TEXT, name TEXT, status TEXT,
                map_name TEXT, description TEXT, content TEXT, mastery TEXT
            );
            CREATE TABLE direct (id TEXT, a TEXT, b TEXT);
            CREATE TABLE links (a TEXT, b TEXT, kind TEXT);
        """)
        self.db.executemany("INSERT INTO points(code,subject,name,status) VALUES (?,?,?,?)", [
            ("a", "bio", "呼吸系统", "未收录"),
            ("b", "chn", "说明顺序", "已收录"),
            ("c", "pe", "运动负荷", "待核"),
            ("d", "phy", "扩散", "已收录"),
            ("e", "bio", "呼吸道", "已收录"),
            ("f", "math", "折线图", "已收录"),
            ("g", "geo", "降水量", "未收录"),
            ("h", "math", "降水量", "已收录"),
        ])

    def test_only_batch_or_published_and_no_direct_links(self):
        self.db.executemany("INSERT INTO direct VALUES (?,?,?)",
                            [("K1", "d", "a"), ("K2", "a", None)])
        self.db.execute("PRAGMA query_only=ON")
        result = 候选(self.db, ["a", "a"])
        self.assertEqual([r["target"] for r in result], ["b"])
        self.assertIn("按组成或路径说明", result[0]["reasons"][0])
        batch = 候选(self.db, ["a", "c"])
        pairs = [frozenset((x["source"], x["target"])) for x in batch]
        self.assertEqual(pairs.count(frozenset(("a", "c"))), 1)
        self.assertTrue(all(row["reasons"] and row["score"] > 0 for row in batch))

    def test_neighbor_is_only_a_lead(self):
        self.db.execute("INSERT INTO links VALUES ('e', 'a', 'PREREQUISITE')")
        self.db.execute("INSERT INTO direct VALUES ('K3', 'f', 'e')")
        result = {x["target"]: x for x in 候选(self.db, ["a"])}
        self.assertIn("K3", result["f"]["reasons"][0])
        self.assertNotIn("e", result)
        self.db.execute("INSERT INTO direct VALUES ('K4', 'a', 'f')")
        self.assertNotIn("f", [x["target"] for x in 候选(self.db, ["a"])])

    def test_literal_terms_and_per_source_limit(self):
        full = 候选(self.db, ["a", "g"])
        self.assertEqual(full, 候选(self.db, ["a", "g"]))
        one = 候选(self.db, ["a", "g"], limit=1)
        self.assertEqual([r["source"] for r in one], ["a", "g"])
        self.assertEqual(one[0], full[0])
        self.assertEqual(one[1]["target"], "h")
        self.assertIn("降水", one[1]["reasons"][0])

    def test_batches_and_bad_codes(self):
        self.assertEqual(候选(self.db, []), [])
        with self.assertRaisesRegex(ValueError, "不存在"):
            候选(self.db, ["a", "不存在"])
        with self.assertRaises(ValueError):
            候选(self.db, ["a"], limit=0)


if __name__ == "__main__":
    unittest.main()
