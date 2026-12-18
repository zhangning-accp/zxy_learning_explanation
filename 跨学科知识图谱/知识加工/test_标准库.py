import sqlite3
import unittest

from 标准库 import SCHEMA, normalized


class IndexTests(unittest.TestCase):
    def test_edition_and_direction(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript(SCHEMA)
        for code,subject in [("甲","math"), ("乙","phy"), ("丙","math")]:
            db.execute("INSERT INTO points(code,subject,point_id,canonical) VALUES(?,?,?,?)",
                       (code,subject,code,normalized(" Ａ 角" if code == "甲" else "a角")))
        db.execute("INSERT INTO direct(id,a,b) VALUES('K1','甲','乙'),('K2','丙',NULL)")
        self.assertEqual(db.execute("SELECT code FROM isolated").fetchall(), [("丙",)])
        self.assertEqual(db.execute("SELECT n FROM duplicates").fetchall(), [(2,)])
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO direct(id,a,b) VALUES('K3','乙','甲')")
