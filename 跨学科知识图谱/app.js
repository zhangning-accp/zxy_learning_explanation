import { el, link, icon } from "./dom.js";
import { buildNetwork, pointExplorer, renderSky } from "./point-map.js";
import { setupFilters } from "./filters.js";
import { setupSound } from "./sound.js";
import { setupSalt } from "./salt.js";
import { setupStages, gradePicker, addMathLinks, mathTopics, renderMath } from "./study.js";

const $ = selector => document.querySelector(selector);
function cell(tag, className, text) {
  const node = el(tag, text, className);
  node.setAttribute("role", tag === "th" ? "rowheader" : "cell");
  return node;
}
async function load(name) {
  const response = await fetch(new URL("./data/" + name + ".json", import.meta.url));
  if (!response.ok) throw new Error(name + " HTTP " + response.status);
  return response.json();
}

function setupUpdates() {
  const trigger = $("#open-updates");
  const dialog = $("#updates");
  const status = dialog.querySelector('[role="status"]');
  const list = dialog.querySelector("ol");
  const kinds = [...dialog.querySelectorAll(".history-kinds button")];
  const labels = new Map(kinds.map(b => [b.value, b.textContent]));
  let records;
  let kind = "";
  let loading = false;
  function showHistory() {
    dialog.scrollTop = 0;
    for (const button of kinds) button.setAttribute("aria-pressed", String(kind === button.value));
    if (!records) return;
    const visible = records.filter(entry => !kind || entry.kind === kind);
    list.replaceChildren(...visible.map(entry => {
      const item = el("li", undefined, entry.kind);
      const date = el("time", entry.time);
      date.dateTime = entry.time.replace(" ", "T") + ":00+08:00";
      item.append(date, el("span", labels.get(entry.kind)), el("h3", entry.title), el("p", entry.content));
      if (entry.relation) {
        const a = link(entry.example + " →", exploreHref(entry.relation));
        a.addEventListener("click", () => dialog.close());
        item.append(a);
      }
      return item;
    }));
    status.hidden = visible.length > 0;
    status.textContent = visible.length ? "" : "暂无更新记录。";
  }
  for (const button of kinds) button.addEventListener("click", () => {
    kind = button.value;
    showHistory();
  });
  trigger.hidden = false;
  trigger.addEventListener("click", async () => {
    dialog.showModal();
    kind = "";
    showHistory();
    if (records || loading) return;
    loading = true;
    status.textContent = "正在读取更新记录…";
    try {
      records = await load("updates");
      if (!Array.isArray(records)) throw new Error("更新记录格式有误");
      showHistory();
    } catch (error) {
      records = undefined;
      console.error(error);
      status.textContent = "暂时无法读取更新记录，请关闭后重新打开。";
    } finally {
      loading = false;
    }
  });
}

function subjectBadge(subject) {
  const badge = el("span", subject.subject, subject.color);
  badge.prepend(icon(subject.subjectId));
  return badge;
}

function endpointDetails(endpoint, points, names, relationId) {
  const record = points.get(endpoint.pointId);
  return {
    subject: names.get(endpoint.subject), subjectId: endpoint.subject, color: "subject-tag s-" + endpoint.subject,
    name: record?.point.mapName ?? record?.point.name ?? endpoint.point,
    stage: record ? record.book.stage : endpoint.stage,
    source: record ? [record.book.name, record.lesson.name].filter(Boolean).join(" · ") : endpoint.source,
    href: record && relationId ? record.href + "/" + relationId : record?.href
  };
}

function orderedEnds(relation) {
  return relation.toolFrom === "b" ? [relation.b, relation.a] : [relation.a, relation.b];
}

function overviewCounts(relations) {
  const counts = new Map();
  const pairs = new Map();
  for (const r of relations) {
    for (const end of [r.a, r.b]) counts.set(end.subject, (counts.get(end.subject) || 0) + 1);
    const pair = [r.a.subject, r.b.subject].sort().join(" ");
    pairs.set(pair, (pairs.get(pair) || 0) + 1);
  }
  return { counts, pairs };
}

function renderGraph({ subjects, groups, relations }, paths, points, names) {
  const all = overviewCounts(relations);
  const updateSky = renderSky(subjects, all.pairs, all.counts);
  const chips = new Map();
  for (const { id, name } of subjects) {
    const a = link("", "#view-" + id, "s-" + id);
    a.append(icon(id), el("span", name), el("span", "", "count"));
    $(".filters").append(a);
    chips.set(id, a);
  }
  const picker = $(".type-picker select");

  function endpoint(point, relationId, role) {
    const td = cell("td", "end");
    const info = endpointDetails(point, points, names, relationId);
    td.append(subjectBadge(info));
    if (role) td.append(el("small", role, "tool-role"));
    td.append(info.href ? link(info.name, info.href, "kp") : el("span", info.name, "kp"),
      el("span", info.stage + " · " + info.source, "src"));
    return td;
  }
  for (const group of groups) {
    const heading = el("tr", undefined, "ghead");
    heading.setAttribute("role", "row");
    const label = cell("td", "", group.name.replace(/^[①-⑥]\s*/, ""));
    label.colSpan = 6;

    heading.append(label);
    $("tbody").append(heading);
    for (const r of relations.filter(r => r.group === group.id)) {
      const row = el("tr", undefined, "s-" + r.a.subject + " s-" + r.b.subject);
      row.id = "relation/" + r.id;
      row.tabIndex = -1;
      row.setAttribute("role", "row");
      const id = cell("th", "id", r.id);
      id.scope = "row";
      const why = cell("td", "why");
      const ask = el("span", "", "ask");
      ask.append(r.question);
      why.append(ask, el("p", r.explanation));
      const exploreLink = link("在图上探索", "#explore/" + r.id, "resource-link");
      exploreLink.dataset.secondSubject = r.b.subject;
      why.append(exploreLink);
      for (const path of paths.filter(p => p.relation === r.id)) {
        why.append(link("一起探究 · " + path.title, "#questions/" + path.id, "resource-link"));
      }
      const evidence = cell("td", "evidence");
      evidence.append(el("span", r.evidence, "ev " + (r.evidence === "原文支撑" ? "ok" : "inf")));
      const [first, second] = orderedEnds(r);
      row.dataset.type = r.type;
      row.dataset.topics = [first, second].flatMap(end => {
        const record = points.get(end.pointId);
        return [...(record?.chapter.topics || []), ...(record?.point.topics || [])];
      }).concat(r.topics || []).join(" ");
      const type = cell("td", r.toolFrom ? "typ directed" : "typ", r.type);
      row.append(id, endpoint(first, r.id, r.toolFrom && "提供方法"), type, endpoint(second, r.id, r.toolFrom && "使用方法"), why, evidence);
      $("tbody").append(row);
    }
  }
  let current;
  return scope => {
    if (current === scope) return;
    const { counts, pairs } = scope.stage ? overviewCounts(scope.relations) : all;
    if (current || scope.stage) updateSky(pairs, counts);
    current = scope;
    picker.length = 1;
    for (const type of new Set(scope.relations.map(r => r.type))) picker.add(new Option(type, type));
    $(".summary").replaceChildren();
    for (const [amount, label] of [[counts.size, "个学科"], [scope.relations.length, "条关系"]]) {
      const item = el("span");
      item.append(el("strong", amount), label);
      $(".summary").append(item);
    }
    for (const [id, chip] of chips) {
      const count = counts.get(id) || 0;
      chip.hidden = !count;
      chip.setAttribute("aria-label", names.get(id) + "，" + count + " 条关系");
      chip.querySelector(".count").textContent = count;
    }
  };
}

function indexPoints(books) {
  const index = new Map();
  for (const book of books) for (const chapter of book.chapters) {
    for (const lesson of chapter.lessons) for (const point of lesson.points) {
      index.set(point.id, { point, book, chapter, lesson, href: lessonHref(book, chapter, lesson) + "/" + point.id });
    }
  }
  return index;
}
function lessonHref(book, chapter, lesson) {
  return ["#books", book.id, chapter.number, lesson.id].join("/");
}
function bookRelation(relation, currentPoint, points, names, paths) {
  const box = el("section", undefined, "book-relation");
  const ends = el("div", undefined, "relation-ends");
  for (const [i, end] of orderedEnds(relation).entries()) {
    if (i === 1) {
      const connector = el("div", relation.type, "relation-connector");
      if (relation.toolFrom) connector.classList.add("directional");
      ends.append(connector);
    }
    const info = endpointDetails(end, points, names, relation.id);
    const node = el("div", undefined, "book-node");
    node.append(subjectBadge(info));
    if (relation.toolFrom) node.append(el("small", i === 0 ? "提供方法" : "使用方法", "tool-role"));
    node.append(info.href && end.pointId !== currentPoint ? link(info.name, info.href, "kp") : el("strong", info.name, "kp"),
      el("small", info.stage + " · " + info.source, "src"));
    ends.append(node);
  }
  box.append(ends);
  box.append(el("p", relation.explanation));
  if (relation.transferSteps?.length) {
    const method = el("details", undefined, "path-review");
    method.append(el("summary", "一步步看这个方法怎么用"));
    const steps = el("ol", undefined, "transfer-steps");
    for (const step of relation.transferSteps) {
      const li = el("li");
      li.append(el("strong", step.title), el("p", step.text));
      steps.append(li);
    }
    method.append(steps);
    box.append(method);
  }
  box.append(el("p", relation.question, "ask"));
  const actions = el("div", undefined, "relation-actions");
  actions.append(link("查看图谱关系 " + relation.id, "#relation/" + relation.id));
  for (const path of paths.filter(p => p.relation === relation.id)) {
    actions.append(link("一起试试 · " + path.title, "#questions/" + path.id));
  }
  box.append(el("small", "关系依据 · " + relation.evidence, "src"), actions);
  return box;
}

function renderBooks(data, args, points, byPoint, names, explore, { scope, grade, pickGrade }) {
  const section = $("#curriculum");
  section.replaceChildren(el("h2", "按教材找"));
  if (scope.stage && scope.editions.some(b => b.grade)) section.append(gradePicker(scope.editions, grade, pickGrade));
  const available = scope.editions.filter(b => !grade || !b.grade || b.grade === grade);
  const book = available.find(b => b.id === args[0]);
  const subjects = el("nav", "", "book-picker subject-picker");
  subjects.setAttribute("aria-label", "选择学科");
  for (const [id, name] of names) {
    const editions = available.filter(b => b.subject === id);
    const first = editions[0];
    if (!first) continue;
    const a = link(name, "#books/" + first.id, "s-" + id);
    a.prepend(icon(id));
    if (!book) {
      const lessons = editions.flatMap(b => b.chapters.flatMap(c => c.lessons));
      a.append(el("small", editions.length + " 册 · " + lessons.length + " 个课时或主题"), icon("right"));
    }
    if (id === book?.subject) a.setAttribute("aria-current", "true");
    subjects.append(a);
  }
  if (!book) {
    subjects.classList.add("bookshelf");
    section.append(el("p", "选一门学科，沿着课本的目录，看看这一课还和哪些学科有关。", "section-intro"), subjects);
    section.append(mathTopics(data.progressions, points, scope.stage, grade));
    return;
  }
  const chapter = book.chapters.find(c => c.number === args[1]) || book.chapters[0];
  const lesson = chapter.lessons.find(l => l.id === args[2]);
  const books = el("nav", "", "book-picker");
  books.setAttribute("aria-label", "选择教材");
  for (const b of available) {
    if (b.subject !== book.subject) continue;
    const a = link(b.name, "#books/" + b.id);
    if (b === book) a.setAttribute("aria-current", "true");
    books.append(a);
  }
  const compact = el("div", undefined, "book-switch");
  for (const picker of [subjects, books]) {
    const select = el("select");
    select.setAttribute("aria-label", picker.getAttribute("aria-label"));
    for (const a of picker.children) {
      select.add(new Option(a.textContent, a.hash, false, a.hasAttribute("aria-current")));
    }
    select.addEventListener("change", () => { location.hash = select.value; });
    compact.append(select);
  }
  section.append(subjects, books, compact);
  const salt = book.id === "chem9b" && chapter.number === "09";
  if ((book.subject === "math" && book.stage === "初中") || salt) {
    const topic = salt ? link("盐水", "#topic/salt", "book-topic") : link("几何与坐标", "#topic/geometry", "book-topic");
    topic.prepend(icon(book.subject));
    topic.append(el("span", "看它和其他学科的联系"), icon("right"));
    section.append(topic);
  }
  const panel = el("div", undefined, "book-layout");
  const contents = el("nav", undefined, "contents");
  contents.setAttribute("aria-label", "章与课时目录");
  const chapterLabel = c => c.label || "第 " + Number(c.number) + " " + (book.unit || "章");
  for (const c of book.chapters) {
    const title = chapterLabel(c) + (c.name ? " · " + c.name : "");
    contents.append(link(title, "#books/" + book.id + "/" + c.number, "chapter-link"));
    if (c !== chapter) continue;
    for (const l of c.lessons) {
      const a = link(l.name, lessonHref(book, c, l));
      const relatedSubjects = new Set();
      for (const p of l.points) for (const r of byPoint.get(p.id) || []) {
        relatedSubjects.add(names.get(r.a.pointId === p.id ? r.b.subject : r.a.subject));
      }
      if (relatedSubjects.size) a.append(el("small", "关联" + [...relatedSubjects].join("、"), "lesson-subjects"));
      if (l === lesson) a.setAttribute("aria-current", "page");
      contents.append(a);
    }
  }
  const article = el("article");
  if (!lesson) {
    article.append(el("h3", chapterLabel(chapter) + " · 已收录 " + chapter.lessons.length + " 个课时"),
      el("p", chapter.coverage));
    const chapterPoints = chapter.lessons.flatMap(l => l.points);
    addMathLinks(article, chapterPoints, data.progressions);
    const entry = chapterPoints.find(p => byPoint.has(p.id));
    if (entry) article.append(el("h4", "从「" + entry.name + "」出发"), explore(entry.id, undefined, false));
  } else {
    article.append(el("h3", lesson.name));
    if (!lesson.points.length && !lesson.reviewPaths?.length) article.append(el("p", "已收录课时名称，知识点待补充。"));
    for (const p of lesson.points) {
      const entry = el("div", undefined, "point");
      const selected = p.id === args[3];
      if (selected) {
        entry.setAttribute("aria-current", "location");
        entry.tabIndex = -1;
        entry.append(link(book.name + " · " + lesson.name, lessonHref(book, chapter, lesson), "point-context"));
      }
      entry.append(el("h4", p.name));
      if (p.content) entry.append(el("p", p.content));
      addMathLinks(entry, [p], data.progressions);
      if (p.source && p.source !== "按课时整理") entry.append(el("small", p.source, "note"));
      const prerequisites = p.prerequisites ?? (p.prerequisite ? [p.prerequisite] : []);
      for (const id of prerequisites) {
        const pre = points.get(id);
        entry.append(link("先学 · " + pre.point.name, pre.href, "resource-link"));
      }
      if (byPoint.has(p.id)) entry.append(explore(p.id, selected ? args[4] : undefined));
      article.append(entry);
    }
    if (lesson.note) article.append(el("p", lesson.note, "note"));
    if (lesson.reviewPaths?.length) {
      article.append(el("h4", "选一个问题，用本章的方法试试"));
      for (const id of lesson.reviewPaths) {
        const path = data.paths.find(item => item.id === id);
        article.append(link(path.title, "#questions/" + id, "resource-link"));
      }
    } else if (lesson.points.length && !article.querySelector(".to-math") && !lesson.points.some(p => byPoint.has(p.id))) {
      article.append(el("p", "这节课的跨学科关系待整理。", "note"));
    }
    if (lesson.pendingRecords?.length) {
      const sources = el("details", undefined, "path-review");
      sources.append(el("summary", "待核对的内容（" + lesson.pendingRecords.length + " 条）"));
      const list = el("ul");
      for (const record of lesson.pendingRecords) {
        list.append(el("li", record.name));
      }
      sources.append(list);
      article.append(sources);
    }
  }
  panel.append(contents, article);
  section.append(panel);
}
function questionChoices(edge, title, start) {
  const choices = el("div", undefined, "question-choices");
  for (const side of [start, start === "a" ? "b" : "a"]) {
    const node = edge[side];
    const a = link(node.subject, exploreHref(edge.relation.id, side), "s-" + node.subjectId);
    a.setAttribute("aria-label", title + " 从" + node.subject + "出发");
    a.prepend(icon(node.subjectId));
    choices.append(a);
  }
  return choices;
}

function setupField(network) {
  const buttons = document.querySelectorAll(".field-plan button");
  function show(button) {
    const edge = network.edges.get(button.dataset.edge);
    const { question } = edge.relation;
    for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
    $("#field-question").replaceChildren(el("strong", question), questionChoices(edge, question, "a"));
  }
  for (const item of buttons) item.addEventListener("click", () => show(item));
  show(buttons[0]);
}

function featuredTopics() {
  return [
    { title: $("#salt-title").textContent, href: "#topic/salt", symbol: "chem" },
    { title: $("#sound-title").textContent, href: "#topic/sound", symbol: "music" },
    { title: $("#field-title").textContent, href: "#topic/track", symbol: "pe" }
  ];
}

function questionsFor(scope, starters) {
  if (!scope.stage) return starters;
  const picks = [];
  const seen = new Set();
  for (const { a, b, relation } of scope.edges) {
    const pair = [a.subjectId, b.subjectId].sort().join("-");
    if (seen.has(pair)) continue;
    picks.push({ title: relation.question, relation: relation.id, start: a.stage === scope.stage ? "a" : "b" });
    seen.add(pair);
  }
  return picks;
}

function renderLearning({ paths, progressions }, id, points, starters, network, scope) {
  const section = $("#learning");
  section.replaceChildren(el("h2", "从问题学"));
  const path = paths.find(p => p.id === id);
  if (!path) {
    section.append(el("p", "挑一个好奇的问题，点任意一门学科出发。", "section-intro"));
    for (const { title, href, symbol } of !scope.stage || scope.stage === "初中" ? featuredTopics() : []) {
      const topic = link(title, href, "book-topic");
      topic.prepend(icon(symbol));
      topic.append(icon("right"));
      section.append(topic);
    }
    const list = el("div", undefined, "question-list");
    for (const { title, relation, start } of questionsFor(scope, starters)) {
      const edge = network.edges.get(relation);
      const item = el("section", undefined, "question-pair s-" + edge[start].subjectId);
      item.append(el("h3", title));
      item.append(questionChoices(edge, title, start));
      list.append(item);
    }
    if (scope.stage) section.append(mathTopics(progressions, points, scope.stage));
    section.append(list);
    if (!scope.stage) section.append(mathTopics(progressions, points, scope.stage));
    const visible = paths.filter(p => scope.ids.has(p.relation));
    if (visible.length) section.append(el("h3", "温度专题"));
    for (const p of visible) {
      const item = el("div", undefined, "question-entry");
      item.append(link(p.title, "#questions/" + p.id), el("p", p.connection));
      section.append(item);
    }
    return;
  }
  const article = el("article", undefined, "path");
  article.append(el("h3", path.title));
  const steps = el("ol", undefined, "steps");
  for (const step of path.steps) {
    const li = el("li");
    li.append(el("strong", step.stage), el("p", step.text));
    steps.append(li);
  }
  article.append(steps, el("h4", "孩子理解了吗？"), el("p", path.outcome), el("h4", "回到教材"));
  for (const id of path.points) {
    const p = points.get(id);
    article.append(link(p.book.name + " · " + p.lesson.name + " · " + p.point.name, p.href, "resource-link"));
  }
  article.append(el("p", path.basis, "note"), link("探索相连的知识点", "#explore/" + path.relation, "resource-link"),
    link("查看关系明细 " + path.relation, "#relation/" + path.relation, "resource-link"));
  section.append(article);
}
function exploreHref(id, side) {
  return "#explore/" + id + (side === "b" ? "/b" : "");
}
function setupSuggestion({ starters }) {
  const box = $("#suggested");
  const button = $("#next-question");
  const featured = [...featuredTopics(), ...starters];
  let choices = featured, current = 0;
  function show() {
    const question = choices[current];
    const a = link("", question.href || exploreHref(question.relation, question.start));
    const action = el("span", "去探索");
    action.append(icon("right"));
    a.append(el("strong", question.title), action);
    box.replaceChildren(a);
  }
  button.addEventListener("click", () => {
    current = (current + 1) % choices.length;
    show();
  });
  return (subjects, scope) => {
    const matching = subjects.length ? scope.relations.filter(r =>
      subjects.every(id => r.a.subject === id || r.b.subject === id)) : [];
    if (subjects.length && !matching.length) {
      button.hidden = true;
      box.replaceChildren(link("这两科还没有直接联系，去看看其他问题吧。", "#questions"));
      return;
    }
    choices = matching.length ? matching.map(r => ({
      title: r.question, relation: r.id, start: subjects[0] === r.a.subject ? "a" : "b"
    })) : scope.stage ? questionsFor(scope, starters) : featured;
    current = 0;
    button.hidden = choices.length < 2;
    show();
  };
}

// 兼容直接使用静态服务器预览尚未导出的内部资料。正式发布只使用公开数据。
function useReaderText(curriculum, graph) {
  if (!curriculum.source?.["查询日期"]) return;
  for (const book of curriculum.books) book.name = book.name.replace(/（\d{4} 标记）/, "（版次待核）");
  for (const book of curriculum.books) for (const chapter of book.chapters) {
    chapter.coverage = /待核|待查|未核/.test(chapter.coverage) ? "部分课时与版次待核对，请以学校教材为准。" : "";
    for (const lesson of chapter.lessons) {
      delete lesson.note;
      for (const p of lesson.points) delete p.source;
    }
  }
  for (const r of graph.relations) if (r.evidence.endsWith("举例")) r.evidence = "示例";
  for (const path of curriculum.paths) path.basis = "问题和提示由图谱根据相关知识点编写。";
}

async function start() {
  const [graph, curriculum] = await Promise.all([load("relations"), load("curriculum")]);
  useReaderText(curriculum, graph);
  for (const node of document.querySelectorAll("[data-icon]")) node.prepend(icon(node.dataset.icon));
  const points = indexPoints(curriculum.books);
  graph.subjects.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  const names = new Map(graph.subjects.map(s => [s.id, s.name]));
  const network = buildNetwork(graph.relations, end => endpointDetails(end, points, names));
  const byPoint = new Map();
  for (const relation of graph.relations) {
    for (const id of new Set([relation.a.pointId, relation.b.pointId])) {
      if (!id) continue;
      if (!byPoint.has(id)) byPoint.set(id, []);
      byPoint.get(id).push(relation);
    }
  }
  const updateOverview = renderGraph(graph, curriculum.paths, points, names);
  setupField(network);
  setupSalt(network, questionChoices);
  setupUpdates();
  function explore(pointId, relationId, inBook = true) {
    const node = network.nodes.get(pointId);
    const preferred = node.links.find(l => l.relation.id === relationId)
      || node.links.find(l => l.relation.transferSteps) || node.links[0];
    return pointExplorer(network, node, network.edges.get(preferred.relation.id),
      relation => bookRelation(relation, inBook ? pointId : null, points, names, curriculum.paths), graph.walks);
  }
  const setSoundVisible = setupSound(network, questionChoices);
  const updateFilters = setupFilters(exploreHref, setupSuggestion(graph), setSoundVisible);
  const nav = $(".sections");
  const readScope = setupStages(curriculum, points, network, route);
  let lastURL;
  function route() {
    if (location.href === lastURL) return;
    const [view, ...args] = location.hash.slice(1).split("/");
    const selection = readScope(view, args[0], args[1]);
    lastURL = location.href;
    const { scope } = selection;
    const books = view === "books", learning = view === "questions", math = view === "math" && curriculum.progressions.length > 0;
    const graphWasHidden = $("#graph").hidden;
    if (view && !["compare", "view"].includes(view.split("-")[0])) $(".sky-view").close();
    const edge = view === "explore" && network.edges.get(args[0]);
    $("#graph").hidden = Boolean(books || learning || edge || math);
    if ($("#graph").hidden) setSoundVisible(false);
    $("#exploration").hidden = !edge;
    $("#curriculum").hidden = !books && !math;
    $("#learning").hidden = !learning;
    for (const a of nav.querySelectorAll("a")) {
      if (a.hash === (books ? "#books" : learning ? "#questions" : edge || math ? "" : "#graph")) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    if (books) renderBooks(curriculum, args, points, byPoint, names, explore, selection);
    else if (learning) renderLearning(curriculum, args[0], points, graph.starters, network, scope);
    else if (math) renderMath($("#curriculum"), curriculum.progressions, points, args, scope.stage);
    else if (edge) {
      const side = args[1] === "b" ? "b" : "a";
      const other = side === "a" ? "b" : "a";
      const prompt = graph.starters.find(item => item.relation === edge.relation.id);
      const heading = el("div", undefined, "explore-heading");
      heading.append(el("h2", prompt?.title || "从「" + edge[side].name + "」出发"),
        link("改从" + edge[other].subject + "出发", exploreHref(edge.relation.id, other), "resource-link"));
      $("#exploration").replaceChildren(heading, explore(edge[side].id, edge.relation.id, false));
    } else {
      updateOverview(scope);
      updateFilters(graphWasHidden, scope);
    }
    const point = books && $('#curriculum .point[aria-current="location"]');
    const target = books ? point || $("#curriculum article") : learning ? $("#learning") : edge ? $("#exploration") : document.getElementById(location.hash.slice(1));
    if (point) point.focus({ preventScroll: true });

    if (math) {
      window.scrollTo(0, 0);
    } else if (view === "topic") {
      $(".detail-heading").scrollIntoView({ block: "start" });
    } else if (target && (books ? args.length >= 3 : view === "relation" || (learning && args.length))) {
      target.scrollIntoView({ block: "start" });
    } else if (books || learning || edge || view === "graph" || !view) {
      window.scrollTo(0, 0);
    }
    $("#notes").textContent = books || learning || math ? "课名和章节请以学校教材为准。进阶问题和跨学科例子由图谱编写。" :
      "点知识点名称可查看教材。标有「教学推断」的联系由图谱根据两科内容整理，部分例子涉及小学或高中知识。";
  }
  $("main").hidden = false;
  nav.hidden = false;
  $("#loading").hidden = true;
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);
  route();
}
start().catch(error => {
  console.error(error);
  $("main").hidden = true;
  $("#loading").hidden = false;
  $("#loading").textContent = "图谱资料加载失败。请确认通过本地预览或网站访问，再刷新重试。";
});
