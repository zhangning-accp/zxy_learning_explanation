"use strict";

const $ = id => document.getElementById(id);
const number = n => n.toLocaleString("zh-CN");
const bookKeys = ["subject_name", "school_system", "edition", "curriculum_standard", "grade", "volume"];
const filters = [...bookKeys, "chapter", "lesson", "state", "mode", "flag"];
const points = new Map(), related = new Map(), texts = new Map();
const types = {
  PREREQUISITE: "先修", TRANSFERS_FROM: "同科迁移", APPLIES_TO: "应用",
  CONTAINS: "包含", CONFUSED_WITH: "易混", ANALOGOUS_TO: "类比", VARIES_AS: "变化关系"
};
let catalog, graph, books, results, active, trail = [], shown, timer;

function el(tag, text, css) {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  if (css) item.className = css;
  return item;
}

function action(text, click, css) {
  const btn = el("button", text, css);
  btn.addEventListener("click", click);
  return btn;
}

function details(label, lines, css) {
  const wrap = el("details", null, css);
  wrap.append(el("summary", label));
  for (const line of lines) {
    if (line) wrap.append(el("p", line));
  }
  return wrap;
}

function options(id, entries, selected, tip = "全部") {
  const input = $(id);
  input.replaceChildren(new Option(tip, ""));
  for (const [key, name] of entries) input.add(new Option(name, key));
  input.value = selected || "";
  if (input.selectedIndex < 0) input.value = "";
  input.disabled = !entries.length;
  input.title = input.selectedOptions[0].text;
}

function configure(values = {}) {
  books = catalog.books;
  for (const key of bookKeys) {
    const valuesForKey = [...new Set(books.map(b => b[key]))];
    if (key === "grade") valuesForKey.sort((a, b) => "六七八九".indexOf(a[0]) - "六七八九".indexOf(b[0]));
    options(key, valuesForKey.map(v => [v, v]), values[key]);
    if ($(key).value) books = books.filter(b => b[key] === $(key).value);
  }
  const chapters = books.length === 1 ? books[0].data.chapters : [];
  options("chapter", chapters.map(c => [c.title, c.title]), values.chapter, chapters.length ? "全部" : "先选定一册");
  const chapter = chapters.find(c => c.title === $("chapter").value);
  const lessons = chapter ? chapter.lessons : [];
  options("lesson", lessons.map((l, i) => [String(i), l.title]), values.lesson, chapter ? "全部" : "先选择章节");
  $("hint").textContent = books.length === 1 ? "已选 " + books[0].book_id + "，章码来自智启。" :
    "符合条件的教材有 " + books.length + " 册。选定一册后可按课查找。";
}

function locate(row) {
  $("query").value = "";
  for (const key of ["flag", "state", "mode"]) $(key).value = "";
  configure({...row.book, chapter: row.chapter.title, lesson: String(row.index)});
  refresh(row.code);
}

function textFor(row) {
  if (!texts.has(row.code)) {
    const {p, book, code, chapter, lesson} = row;
    texts.set(code, [code, p.name, p.description, p.mastery_indicator, p.lesson, p.lesson_code,
      p.section_code, p.contexts?.join(" "), chapter.title, lesson.title, book.book_id,
      book.subject_name, book.edition, book.grade + book.volume, p.project?.id, p.project?.lesson,
      p.project?.name, p.project?.links.join(" ")].join(" ").toLowerCase());
  }
  return texts.get(row.code);
}

function refresh(prefer) {
  clearTimeout(timer);
  const terms = $("query").value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const chosen = Object.fromEntries(filters.map(k => [k, $(k).value]));
  const allowed = new Set(books);
  const first = [], other = [];
  for (const row of points.values()) {
    const {book, chapter, index, lesson, p, state, code} = row;
    if (!allowed.has(book) || (chosen.state && state !== chosen.state) ||
        (chosen.flag && !p.flags.includes(chosen.flag)) || (chosen.mode && chosen.mode !== lesson.mode) ||
        (chosen.chapter && chapter.title !== chosen.chapter) || (chosen.lesson && String(index) !== chosen.lesson)) continue;
    if (!terms.every(t => /^k\d+$/.test(t) ? p.project?.links.includes(t.toUpperCase()) : textFor(row).includes(t))) continue;
    const exact = terms.length === 1 && (code.toLowerCase() === terms[0] || p.name.toLowerCase() === terms[0]
      || p.project?.links.some(k => k.toLowerCase() === terms[0]));
    (exact ? first : other).push(row);
  }
  results = first.concat(other);
  $("count").textContent = number(results.length) + " 个知识点";
  $("apply").textContent = "查看 " + number(results.length) + " 条结果";
  const n = Object.values(chosen).filter(Boolean).length;
  $("toggle").textContent = n ? "筛选 (" + n + ")" : "筛选";
  document.body.classList.remove("reading");
  $("list").replaceChildren();
  $("list").scrollTop = 0;
  $("detail").replaceChildren();
  trail = [];
  shown = 0;
  if (!results.length) {
    const empty = el("div", "没有匹配的知识点。试试其他关键词或放宽筛选条件。", "empty");
    empty.append(action("清空搜索和筛选", reset, "more"));
    $("list").append(empty);
    return;
  }
  active = results.find(r => r.code === prefer) || results[0];
  more();
  display(active);
}

function more() {
  const list = $("list");
  list.querySelector(".more")?.remove();
  for (const row of results.slice(shown, shown + 50)) {
    const {book, p, state, lesson} = row;
    const btn = action("", () => { trail = []; openRow(row); }, "result");
    btn.dataset.id = row.code;
    btn.setAttribute("aria-current", String(row === active));
    const loc = el("div", null, "meta");
    loc.append(el("b", book.subject_name), el("span", book.grade + book.volume));
    if (state !== "未收录") loc.append(el("span", state, "state" + (state === "待核" ? " pending" : "")));
    btn.append(loc, el("strong", p.name), el("span", book.edition + " · " + book.school_system + " · " + lesson.title, "sub"));
    list.append(btn);
    shown++;
  }
  if (shown < results.length) list.append(action("继续显示 " + Math.min(50, results.length - shown) + " 条", more, "more"));
}

function openRow(row) {
  document.body.classList.add("reading");
  display(row);
  $("detail").focus({preventScroll:true});
}

function reference(label, code) {
  if (!points.has(code) || code === active.code) return el("strong", label);
  return action(label, () => { trail.push(active); openRow(points.get(code)); });
}

function showProject(panel, row) {
  const project = row.p.project;
  if (!project) return;
  panel.append(el("h3", "正式图谱" + (project.links.length ? "中的跨学科联系" : "中的记录")));
  const chapter = project.chapter === "unplaced" ? "章节待核" : "章码 " + project.chapter;
  panel.append(el("p", [project.book, chapter, project.lesson, project.name].join(" / "), "sub"));
  const searched = $("query").value.trim().toUpperCase().split(/\s+/);
  const ordered = [...project.links].sort((a,b) => Number(searched.includes(b)) - Number(searched.includes(a)));
  for (const key of ordered) {
    const edge = catalog.projectRelations[key];
    const section = el("section", null, "bridge");
    const route = el("div", null, "route");
    const [a,b] = edge.toolFrom === "b" ? [edge.b,edge.a] : [edge.a,edge.b];
    route.append(el("span", key + " " + edge.type), reference(a.subject + " · " + a.name, a.code),
      el("span", edge.toolFrom ? "→" : "—", "arrow"), reference(b.subject + " · " + b.name, b.code));
    section.append(route, el("p", edge.explanation));
    panel.append(section);
  }
}

function showRelated(panel, row) {
  const edges = related.get(row.code) || [];
  panel.append(el("h3", "智启的学科内关系（" + edges.length + "）"));
  if (!edges.length) panel.append(el("p", "本次导出中没有连到其他概念的记录。", "sub"));
  for (const edge of edges) {
    const incoming = edge.to === row.code;
    const id = incoming ? edge.from : edge.to;
    const target = points.get(id);
    const book = target?.book || graph.outside[id];
    const wrap = el("div", null, "related");
    const route = el("div", null, "route");
    const kind = edge.type === "PREREQUISITE" ? (incoming ? "前置知识" : "后续知识") : types[edge.type] || edge.type;
    route.append(el("span", kind, "badge"), reference(target?.p.name || book.name, id));
    if (edge.evidence.startsWith("教学推断")) route.append(el("span", "教学推断", "badge warn"));
    const source = book.book_id === row.book.book_id ? "同册" : book.edition + " " + book.grade + book.volume;
    const meta = el("div", source + " · " + id + (target ? "" : "（小学出处）"), "sub");
    wrap.append(route, meta, details("查看依据", [edge.evidence || "未提供文字依据", edge.id,
      edge.from + " → " + edge.to + "（原始记录顺序）", edge.path]));
    panel.append(wrap);
  }
}

function display(row) {
  active = row;
  for (const button of $("list").querySelectorAll(".result"))
    button.setAttribute("aria-current", String(button.dataset.id === row.code));
  const {p, book, code, chapter, lesson, state} = row;
  const panel = $("detail");
  const top = el("div", null, "top");
  top.append(action("返回结果", () => document.body.classList.remove("reading"), "mobile"));
  if (trail.length) top.append(action("返回上一知识点", () => openRow(trail.pop())));
  const meta = el("div", null, "meta");
  meta.append(el("span", book.subject_name, "badge"), el("span", [book.edition, book.school_system,
    book.grade + book.volume, book.curriculum_standard + " 课标"].join(" · ")));
  const tags = el("div", null, "meta");
  tags.append(el("span", state, "badge" + (state === "待核" ? " warn" : "")), el("span", code));
  for (const flag of p.flags) tags.append(el("span", flag, "badge warn"));
  const lookup = lesson.mode === "课时字段" ? "查看同课记录" : lesson.mode === "活动线索" ? "查看同一活动" : "查看同组记录";
  top.append(meta, action(lookup, () => locate(row), "locate"));
  panel.replaceChildren(top, el("h2", p.name), tags);
  panel.append(el("p", lesson.mode + "　" + chapter.title + " / " + lesson.title));
  if (p.note) panel.append(el("p", p.note, "note"));
  if (p.flags.includes("说明复述名称")) panel.append(el("p", "智启的说明只复述了名称或学习目标。", "sub"));
  else if (p.description) panel.append(el("p", p.description));
  const source = [p.lesson && "原课名　" + p.lesson, p.lesson_code && "课号　" + p.lesson_code,
    p.section_code && "段码　" + p.section_code, p.contexts && "活动　" + p.contexts.join(" ｜ "),
    p.mastery_indicator && "掌握要求　" + p.mastery_indicator,
    "分册　" + book.book_id + "　版本 " + book.content_version, book.path];
  panel.append(details("查看智启出处", source, "source"));
  showProject(panel, row);
  showRelated(panel, row);
  panel.scrollTop = 0;
}

function toggleFilters() {
  const open = document.body.classList.toggle("filtering");
  $("toggle").setAttribute("aria-expanded", String(open));
}

function reset() {
  $("query").value = "";
  for (const key of filters) $(key).value = "";
  configure();
  refresh();
}

async function offlineFiles() {
  if (!window.DecompressionStream) throw Error("当前浏览器无法解压离线数据。");
  // file: 页面可以加载同目录普通脚本，不能直接 fetch 相邻 JSON。
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "离线数据.js";
    script.onload = resolve;
    script.onerror = () => reject(Error("无法读取同目录的离线数据.js。"));
    document.head.append(script);
  });
  const raw = atob(window.zhiqiData);
  delete window.zhiqiData;
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).json();
}

async function readFiles() {
  async function read(name) {
    const response = await fetch(name, {cache:"no-store"});
    if (!response.ok) throw Error(name + " 读取失败");
    return response.json();
  }
  const directory = await read("目录.json");
  const subjects = new Set(directory.books.map(b => b.subject_name));
  const names = ["关系.json", ...Array.from(subjects, s => "分科/" + s + ".json")];
  const files = {"目录.json": directory};
  await Promise.all(names.map(async name => { files[name] = await read(name); }));
  return files;
}

async function load() {
  for (const key of filters) options(key, [], "", "读取中…");
  let offline = location.protocol === "file:";
  const files = offline ? await offlineFiles() : await readFiles().catch(() => {
    offline = true;
    $("scope").textContent = "正在读取离线备份…";
    return offlineFiles();
  });
  catalog = files["目录.json"];
  graph = files["关系.json"];
  const subjects = new Set(catalog.books.map(b => b.subject_name));
  for (const book of catalog.books) {
    book.data = files["分科/" + book.subject_name + ".json"][book.book_id];
    for (const chapter of book.data.chapters) {
      chapter.lessons.forEach((lesson, index) => {
        for (const code of lesson.ids) {
          const p = book.data.points[code];
          points.set(code, {book, chapter, lesson, index, p, code, state:p.project?.status || "未收录"});
        }
      });
    }
  }
  for (const edge of graph.edges) {
    for (const code of [edge.from, edge.to]) {
      if (!related.has(code)) related.set(code, []);
      related.get(code).push(edge);
    }
  }
  $("scope").textContent = subjects.size + " 科 · " + catalog.books.length + " 册 · " + (offline ? "离线" : "本地");
  for (const [key, counts] of [["mode", catalog.locations], ["state", catalog.states], ["flag", catalog.flags]])
    options(key, Object.keys(counts).map(k => [k, k + " (" + number(counts[k]) + ")"]));
  $("query").disabled = false;
  $("query").addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => refresh(), 150);
  });
  $("reset").onclick = reset;
  $("toggle").onclick = $("apply").onclick = toggleFilters;
  for (const key of filters) $(key).addEventListener("change", () => {
    const values = Object.fromEntries(filters.slice(0,filters.indexOf(key)+1).map(k => [k, $(k).value]));
    if (bookKeys.includes(key) || key === "chapter") configure(values);
    refresh();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "/" && e.target !== $("query")) { e.preventDefault(); $("query").focus(); }
    if (e.key === "Escape" && e.target !== $("query")) {
      if (document.body.classList.contains("filtering")) toggleFilters();
      else document.body.classList.remove("reading");
    }
  });
  reset();
}

load().catch(error => {
  $("scope").textContent = "未能加载资料";
  $("count").textContent = "未加载";
  for (const key of filters) options(key, [], "", "未加载");
  $("list").append(el("p", error.message + (location.protocol === "file:" ?
    " 请双击上一级目录的“打开底库.cmd”启动检索。" : " 请检查底库文件是否齐全。"), "empty"),
    action("重新加载", () => location.reload(), "more"));
});
