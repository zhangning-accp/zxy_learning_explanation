"""用小样验证正式数据、公开导出和审核工具共用的规则。"""
import unittest

from validate import validate, validate_updates


def book(point_id, subject, *, book_id=None, **metadata):
    point = dict(id=point_id, name=point_id, source="课本")
    lesson = dict(id="1", points=[point])
    return dict(id=book_id or "book-" + point_id, subject=subject,
                chapters=[dict(number="01", lessons=[lesson])], **metadata)


def graph(*relations):
    return dict(subjects=[dict(id="math"), dict(id="it")], groups=[dict(id="g")],
                relations=list(relations), starters=[], walks=[])


class StageTests(unittest.TestCase):
    def test_grade_boundaries_and_unsplit_volumes(self):
        books = [book("p1", "math", stage="小学", grade=1), book("p6", "math", stage="小学", grade=6),
                 book("m7", "math", stage="初中", grade=7), book("m9", "math", stage="初中", grade=9),
                 book("data", "it", book_id="it-standard", stage="初中"), book("h", "math", stage="高中")]
        validate(dict(books=books, paths=[], progressions=[]), graph())

    def test_require_explicit_stage_and_matching_grade(self):
        for fields in [dict(grade=2), dict(stage="大学"), dict(stage="小学"), dict(stage="初中"),
                       dict(stage="小学", grade=True), dict(stage="小学", grade=0),
                       dict(stage="小学", grade=7), dict(stage="初中", grade=6),
                       dict(stage="初中", grade=10), dict(stage="初中", grade="7"),
                       dict(stage="高中", grade=9)]:
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                validate(dict(books=[book("sample", "math", **fields)], paths=[], progressions=[]), graph())

    def test_endpoint_has_exactly_one_source_of_stage(self):
        curriculum = dict(books=[book("ratio", "math", stage="小学", grade=6)], paths=[], progressions=[])
        edge = dict(id="K1", group="g", type="方法共通", explanation="方法", evidence="示例",
                    a=dict(subject="math", pointId="ratio"),
                    b=dict(subject="it", nodeId="code", point="编码", source="必修", stage="高中"))
        validate(curriculum, graph(edge))
        detached = dict(subject="it", nodeId="code", point="编码", source="必修")
        for invalid in [dict(edge, a=dict(edge["a"], stage="小学")), dict(edge, b=detached),
                        dict(edge, b=dict(detached, stage="大学")),
                        dict(edge, a=dict(subject="math", pointId="book-ratio"))]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                validate(curriculum, graph(invalid))
        with self.assertRaises(ValueError, msg="同一册外节点必须属于同一学段"):
            validate(curriculum, graph(edge, dict(edge, id="K2", b=dict(detached, stage="初中"))))


class HistoryTests(unittest.TestCase):
    def test_only_public_releases_link_to_graph_examples(self):
        data = graph(dict(id="K1"))
        entry = dict(time="2026-12-28 07:00", title="数轴", content="新例子")
        progress = dict(entry, kind="progress")
        release = dict(entry, kind="release", time="2026-12-28 08:00", relation="K1", example="例子")
        validate_updates([release, progress], data)
        for invalid in [entry, dict(entry, kind="draft"), dict(release, kind="progress"),
                        dict(release, relation="K2")]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                validate_updates([invalid], data)
        with self.assertRaises(ValueError):
            validate_updates([progress, release], data)


class ProgressionTests(unittest.TestCase):
    def setUp(self):
        self.books = [book("share", "math", stage="小学", grade=2),
                      book("round", "math", stage="小学", grade=5),
                      book("limits", "math", stage="初中", grade=7),
                      book("sample", "math", stage="高中"),
                      book("encoding", "it", stage="高中")]
        self.track = dict(id="share-equally", title="余数还能再分吗？", topic="运算与运算律",
                          steps=self.steps("share", "round", "limits", "sample"))

    @staticmethod
    def steps(*ids):
        return [dict(point=pid, text="这个量可以继续分吗？") for pid in ids]

    def validate_tracks(self, *tracks):
        validate(dict(books=self.books, paths=[], progressions=list(tracks)), graph())

    def test_only_distinct_math_points_in_stage_order(self):
        self.validate_tracks(self.track)
        for ids in [(), ("share",), ("share", "round"), ("share", "unknown"),
                    ("share", "encoding"), ("share", "share", "limits"),
                    ("share", "sample", "limits")]:
            with self.subTest(ids=ids), self.assertRaises(ValueError):
                self.validate_tracks(dict(self.track, steps=self.steps(*ids)))

    def test_require_unique_link_ids_and_explanations(self):
        with self.assertRaises(ValueError, msg="同一个进阶编号不可复用"):
            self.validate_tracks(self.track, self.track)
        for fields in [dict(id="a/b"), dict(id="A B"), dict(topic="  "), dict(title=""),
                       dict(steps=[dict(point="share", text=""), dict(point="limits", text="再想想")])]:
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                self.validate_tracks(dict(self.track, **fields))

    def test_malformed_progression_raises_validation_error(self):
        for track in [{}, dict(self.track, id=10), dict(self.track, topic=None),
                      dict(self.track, steps=[None]), dict(self.track, steps=[dict(point=[], text="说明")]),
                      dict(self.track, steps=[dict(point="share", text=None)])]:
            with self.subTest(track=track), self.assertRaises(ValueError):
                self.validate_tracks(track)
