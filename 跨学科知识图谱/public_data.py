"""从内部核对资料生成网页所用的三份 JSON，保留教材定位与图谱引用。"""
import json
import re
from pathlib import Path

from validate import validate, validate_updates


def chapter_summary(chapter):
    """保留课程说明，去掉采集过程。不能把尚待确认的课时写成已核实。"""
    original = chapter["coverage"]
    parts = re.split(r"(?<=[。！？])", original)
    internal = r"智启|平台码|平台没有|平台列出|章码|重名记录|采集记录|原有记录|回查|标记为|单列事件|只查到"
    summary = "".join(p for p in parts if not re.search(internal, p))
    if not summary:
        names = [lesson["name"] for lesson in chapter["lessons"]]
        summary = "这里可以找到" + "、".join(names[:3]) + ("等内容。" if len(names) > 3 else "。")
    if re.search(r"待核|尚未核|待查|未提供|未给出", original) and not re.search(r"待核|尚未核", summary):
        summary += "具体章课和版本待核对。"
    return summary


def source_note(original):
    """页面已列册别和课名，只补充节号、来源依据和不确定性。"""
    if "智启" not in original:
        return original
    notes = []
    for part in original.split(" · "):
        if "教学推断" in part:
            notes.append("部分先修关系为教学推断")
        elif "活动定位" in part or "定位活动" in part or "版活动" in part:
            notes.append("课次根据教材活动推定")
        elif re.search(r"\d{4} 标记", part):
            notes.append(part.split("，")[-1] if "，" in part else "版次待核")
        elif re.fullmatch(r"\d+\.\d+\.\d+", part):
            notes.append("第 " + part + " 节")
        elif re.search(r"待核|校正|古城年代|例句|木艺加工|按画卷", part):
            notes.append(part)
        elif "蓝田头骨" in part:
            notes.append("蓝田头骨保存程度与郧县人年代仍需核对")
    return " · ".join(notes) or "按课时整理"


def prepare_curriculum(curriculum):
    curriculum["source"] = {"核对范围": "课名和章节请以学校教材为准。跨学科例子由图谱编写。"}
    for book in curriculum["books"]:
        book["name"] = re.sub(r"（\d{4} 标记）", "（版次待核）", book["name"])
        for chapter in book["chapters"]:
            chapter.pop("directorySources", None)
            chapter["coverage"] = chapter_summary(chapter)
            for lesson in chapter["lessons"]:
                lesson.pop("platformCode", None)
                if "智启" in lesson.get("note", ""):
                    lesson.pop("note")
                if lesson.get("pendingRecords"):
                    lesson["note"] = "下列内容还涉及后续章节，所属课时待核对。"
                    lesson["pendingRecords"] = [{"name": p["name"]} for p in lesson["pendingRecords"]]
                for point in lesson["points"]:
                    point.pop("platformCode", None)
                    if "平台" in point.get("masteryNote", ""):
                        point.pop("masteryNote")
                    point["source"] = source_note(point["source"])
    for path in curriculum["paths"]:
        if "智启" in path["basis"]:
            path["basis"] = "问题和提示由图谱根据相关知识点编写。"


def public_data(directory):
    data = {name: json.loads((Path(directory) / f"{name}.json").read_text("utf-8"))
            for name in ("curriculum", "relations", "updates")}
    prepare_curriculum(data["curriculum"])
    for relation in data["relations"]["relations"]:
        if relation["evidence"] == "智启举例":
            relation["evidence"] = "示例"
    # 保留旧链接依赖的 id 和 pointId。新资料若引入未处理的来源字段，先检查再发布。
    private = r"智[启啟]|zhiqi|zq\.aiec|platformCode|platformPrerequisite|https?://"
    for name, doc in data.items():
        if re.search(private, json.dumps(doc, ensure_ascii=False), re.I):
            raise ValueError(f"{name}.json 仍含内部标记或外部链接，请核对公开内容")
    return data


def export_data(directory, target):
    """写入全新的 data 子目录，绝不就地覆盖内部资料。"""
    out = Path(target) / "data"
    if out.exists() or out.resolve().is_relative_to(Path(directory).resolve()):
        raise FileExistsError("请指定新的导出目录，避免覆盖现有数据。")
    data = public_data(directory)
    validate(data["curriculum"], data["relations"])
    validate_updates(data["updates"], data["relations"])
    out.mkdir(parents=True, exist_ok=False)
    for name, doc in data.items():
        with (out / f"{name}.json").open("x", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
