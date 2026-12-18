"""用本地文字、学习任务和图上的邻点找线索。排名只用于安排复核顺序。"""
import math
import re
from collections import defaultdict


# 同组词可以共用一种方法，也可能只是在相似情境里出现。保留命中的原词供逐项判断。
主题 = {
    "按组成或路径说明": "说明顺序 说明的顺序 说明提纲 空间顺序 逻辑顺序 先后顺序 经过哪些 呼吸道 消化道 循环系统 呼吸系统",
    "安排说明层次": "说明提纲 说明层次 信息层级 制作步骤 先后顺序 展板 顺序选择 说明性文章 工艺流程 剪制顺序",
    "气体交换与运动": "气体交换 呼吸道 呼吸系统 肺泡 呼吸次数 呼吸频率 运动负荷 扩散",
    "运动快慢": "路程 平均速度 变速运动 参照物 变速跑 加速跑 百米跑 步频 步幅 配速",
    "光与色彩": "色散 色光 三原色 三棱镜 彩虹 颜色 色彩 色调",
    "发声和听觉": "声波 声源 介质传播 发声 乐器 振动 震动 音色 音高 音调 响度 鼓膜 元音",
    "分离混合物": "过滤 滤液 结晶 提纯 沉淀 悬浮物 水质 净水",
    "溶液浓度": "浓度 质量分数 百分数 浓稀 盐水 汤变咸 溶质",
    "求单位量": "复合单位 每单位 比值 密度 单价 人均 频率",
    "观察变化趋势": "折线图 温度变化 气温变化 每年 排放量 碳达峰 时间变化",
    "对照实验": "单一变量 控制变量 对照实验 对照组 其他条件相同 其他条件相近",
    "从部分估计整体": "抽样 样本 发芽率 问卷 随机抽 调查对象",
    "气象记录": "天气 气温 降水 天气预报 气象站 温度计 温度变化",
    "水的去向": "蒸发 蒸腾 水循环 晒盐 凝结 水蒸气",
    "由气态变成液态": "液化 露珠 小水滴 凝露 凝结 蒸馏",
    "正负和基准": "正负数 负数 相反数 零下 海拔 方向相反 低于海平面",
    "平面对称": "平面镜 镜像 对称 对折 折痕 剪纸",
    "立体与平面": "展开图 包装盒 立体模型 纸盒 折边",
    "方向与定位": "坐标 经纬网 经纬度 方位 方向和距离 指路 导览 地图",
    "尺度和换算": "比例尺 缩尺 设计图 实际距离 单位换算 度量衡",
    "证据与判断": "史料 论据 举例论证 评价依据 事实依据 证据 考古 实物资料",
    "记录和传播": "展签 展板 展品说明 说明牌 读者 受众",
    "景物传情": "情景交融 借景抒情 意象 意境 山水 景物描写 烘托氛围",
    "朗读和节奏": "朗读 停连 重音 节奏 音符 拍子 节拍 时值 断句",
    "动作和时态": "动作描写 现在进行时 正在做 动词",
    "评价和改进": "自评 互评 评价改进 反馈 听取评价 自我评价",
    "协作和分工": "小组合作 在线协作 共同目标 团队合作 分工合作",
    "种植条件": "农耕 农业生产 灌溉 耕种 旱作 栽培 播种 土壤 植株",
}
规则 = {label: re.compile("|".join(sorted(words.split(), key=len, reverse=True)))
      for label, words in 主题.items()}
停用 = set(("学生 能够 可以 掌握 学习 理解 了解 指出 描述 运用 说明 分析 解释 通过 进行 一个 一种 "
          "什么 怎样 为什么 作用 变化 不同 相同 之间 关系 方法 主要 例如 影响 表示 意义 相关 "
          "概念 特点 特征 以及 常见 定义 知识 形成 其中 根据 实际 技能 能力 出现 如何 观察 "
          "条件 应用 内容 依据 结合 围绕 部分 各部 表达 结构 设计 选择 合理 情境 含义 过程 提供").split())


def 词项(text):
    for s in re.findall(r"[\u4e00-\u9fff]{2,}|[a-zA-Z]{2,}", text.casefold()):
        if s.isascii():
            yield s
        else:
            for i in range(len(s) - 1):
                w = s[i:i+2]
                if w not in 停用 and not w.startswith(("和", "或", "的", "与", "了", "及")):
                    yield w


def 特征(row):
    title = " ".join(row[k] or "" for k in ("name", "map_name"))
    mastery = (row["mastery"] or "").removeprefix("能够依据教材要求理解、辨析或运用：")
    body = " ".join(((row["description"] or "")[:360], row["content"] or "", mastery[:160]))
    # 二字片段可发现教材原词，标题比正文更重要。同一句重复不增加权重。
    tokens = dict.fromkeys(词项(body), 1)
    tokens.update(dict.fromkeys(词项(title), 2))
    cues = {}
    for label, pattern in 规则.items():
        in_title = pattern.search(title)
        match = in_title or pattern.search(body)
        if match:
            tokens[label] = 4 if in_title else 3
            cues[label] = match.group()
    return tokens, cues


def 候选(db, codes, limit=8, skip=frozenset()):
    """输入原始码，每点至多返回 limit 条。本批内的同一对只保留最先选中的方向。"""
    if not isinstance(limit, int) or limit < 1:
        raise ValueError("每点候选数须为正整数")
    codes = list(dict.fromkeys(codes))
    if not codes:
        return []
    query = "SELECT code,subject,name,map_name,description,content,mastery FROM points WHERE "
    pool = {r["code"]: r for r in db.execute(query + "status='已收录'")}
    for start in range(0, len(codes), 500):
        part = codes[start:start+500]
        marks = ",".join("?" for _ in part)
        for r in db.execute(query + f"code IN ({marks})", part):
            pool[r["code"]] = r
    missing = set(codes) - pool.keys()
    if missing:
        raise ValueError("找不到原始码 " + "、".join(sorted(missing)))

    # 原先的跨科关系双向排除。先修或包含关系只提供查找方向，不推断工具迁移。
    existing = defaultdict(dict)
    for r in db.execute("SELECT id,a,b FROM direct WHERE a IS NOT NULL AND b IS NOT NULL"):
        a, b, k = r["a"], r["b"], r["id"]
        existing[a][b] = existing[b][a] = k
    neighbors = defaultdict(set)
    inputs = set(codes)
    for r in db.execute("SELECT a,b FROM links WHERE kind IN ('PREREQUISITE','CONTAINS')"):
        a, b = r["a"], r["b"]
        if a in inputs and b in pool:
            neighbors[a].add(b)
        if b in inputs and a in pool:
            neighbors[b].add(a)

    terms, cues, index = {}, {}, defaultdict(list)
    for code, row in pool.items():
        terms[code], cues[code] = 特征(row)
        for w in terms[code]:
            index[w].append(code)
    idf = {w: 1 + math.log((1 + len(pool)) / (1 + len(group))) for w, group in index.items()}
    results, seen = [], set()
    for src in codes:
        via = {}
        for mid in sorted(neighbors[src]):
            if pool[src]["subject"] == pool[mid]["subject"]:
                for dst, k in existing[mid].items():
                    if dst in pool:
                        via.setdefault(dst, f"同科邻点「{pool[mid]['name']}」已有跨科关系 {k}")
        shared = defaultdict(list)
        for w in terms[src]:
            for dst in index[w]:
                shared[dst].append(w)
        ranked = []
        for dst in shared.keys() | via.keys():
            if (pool[src]["subject"] == pool[dst]["subject"] or dst in existing[src]
                    or tuple(sorted((src, dst))) in skip or (dst, src) in seen):
                continue
            words = shared[dst]
            def weight(w):
                return idf[w] * (terms[src][w] + terms[dst][w]) / 2
            labels = sorted((w for w in words if w in 主题), key=weight, reverse=True)
            pieces = sorted((w for w in words if w not in 主题), key=weight, reverse=True)
            # 仅在正文偶遇一个二字片段，不足以发起复核。
            if not labels and dst not in via and len(pieces) < 2:
                if not pieces or min(terms[src][pieces[0]], terms[dst][pieces[0]]) < 2:
                    continue
            reasons = [f"{w}（{cues[src][w]}、{cues[dst][w]}）" for w in labels[:2]]
            if pieces:
                reasons.append("共同词片段 " + "、".join(pieces[:3]))
            if dst in via:
                reasons.append(via[dst])
            # 限制重复词片段的影响，避免长段落以篇幅取胜。分值不代表正确率。
            score = sum(weight(w) for w in labels[:2] + pieces[:3]) + (8 if dst in via else 0)
            ranked.append(dict(source=src, target=dst, score=round(score, 3), reasons=reasons))
        top = sorted(ranked, key=lambda x: (-x["score"], x["target"]))[:limit]
        results.extend(top)
        seen.update((src, x["target"]) for x in top)
    return results
