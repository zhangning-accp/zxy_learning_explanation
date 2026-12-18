import sqlite3
import unittest

from 审核 import pair, revisit, screen
from 标准库 import SCHEMA


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(SCHEMA)
        self.db.executemany("INSERT INTO points(code,name,subject) VALUES(?,?,?)",
                            [("a", "测量", "phy"), ("b", "长度", "math"), ("c", "速度", "phy")])
        self.row = dict(source="a", target="b", decision="待核", note="待查使用单位")
        self.batch = dict(codes=["a"], candidates=[self.row])

    def test_changes(self):
        screen(self.db, self.batch, [self.row], set(), {})
        records = {pair("b","a"): self.row}
        self.assertEqual(revisit(self.db, ["b"], records), ([], {("a","b")}))
        self.db.execute("UPDATE points SET status='已收录' WHERE code='b'")
        fresh, done = revisit(self.db, ["b"], records)
        self.assertEqual(fresh[0]["target"], "a")
        self.assertFalse(done)

    def test_block_invalid(self):
        for rows in ([], [self.row, self.row], [dict(self.row, target="c")],
                     [dict(self.row, decision="复用", edge="K2")],
                     [dict(self.row, decision="排除", edge="K1")],
                     [dict(self.row, note=" ")]):
            with self.assertRaises(ValueError):
                screen(self.db, self.batch, rows, {"K1"}, {})

    def test_cannot_approve_other_pair(self):
        approved = dict(self.row, decision="采纳", edge="K2")
        with self.assertRaises(ValueError):
            screen(self.db, self.batch, [approved], set(), {"K2": ("b","c")})
        screen(self.db, self.batch, [approved], set(), {"K2": ("a","b")})
