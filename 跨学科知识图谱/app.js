import { el, link, svg } from "./dom.js";
import { buildNetwork, pointExplorer } from "./point-map.js";
import { setupFilters } from "./filters.js";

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
  let loading = false;
  trigger.hidden = false;
  trigger.addEventListener("click", async () => {
    dialog.showModal();
    dialog.scrollTop = 0;
    if (list.childElementCount || loading) return;
    loading = true;
    status.textContent = "正在读取更新记录…";
    try {
      const entries = await load("updates");
      const items = entries.map(({ time, title, content, relation, example }, index) => {
        const item = el("li");
        const date = el("time", time);
        date.dateTime = time.replace(" ", "T") + ":00+08:00";
        item.append(date);
        if (index === 0) item.append(el("span", "最新"));
        item.append(el("h3", title), el("p", content));
        if (relation) {
          const a = link(example + " →", "#explore/" + relation);
          a.addEventListener("click", () => dialog.close());
          item.append(a);
        }
        return item;
      });
      list.replaceChildren(...items);
      status.hidden = items.length > 0;
      status.textContent = items.length ? "" : "暂无更新记录。";
    } catch (error) {
      console.error(error);
      status.textContent = "暂时无法读取更新记录，请关闭后重新打开。";
    } finally {
      loading = false;
    }
  });
}

function endpointDetails(endpoint, points, names, relationId) {
  const record = points.get(endpoint.pointId);
  return {
    subject: names.get(endpoint.subject), color: "subject-tag s-" + endpoint.subject,
    name: record?.point.mapName ?? record?.point.name ?? endpoint.point,
    source: record ? [record.book.name, record.lesson.name, record.point.source].filter(Boolean).join(" · ") : endpoint.source,
    href: record && relationId ? record.href + "/" + relationId : record?.href
  };
}

function orderedEnds(relation) {
  return relation.toolFrom === "b" ? [relation.b, relation.a] : [relation.a, relation.b];
}

function renderGraph({ subjects, groups, relations }, paths, points, names) {
  const positions = new Map();
  const pairs = new Map();
  for (const r of relations) {
    const pair = [r.a.subject, r.b.subject].sort().join(" ");
    pairs.set(pair, (pairs.get(pair) || 0) + 1);
  }
  for (const [amount, label] of [[subjects.length, "个学科"], [relations.length, "条关系"]]) {
    const item = el("p");
    item.append(el("strong", amount), label);
    $(".summary").append(item);
  }
  function filter(id, name, count) {
    const a = link("", "#view-" + id, id === "all" ? "all-filter" : "s-" + id);
    if (id !== "all") a.append(el("span", "", "dot"));
    a.append(el("span", name), el("span", count, "count"));
    $(".filters").append(a);
    const anchor = el("span", "", "anchor");
    anchor.id = "view-" + id;
    $("#anchors").append(anchor);
  }
  filter("all", "全部学科", relations.length);
  // 沿椭圆按弧长等距排列，避免两侧学科挤在一起。起点设在正上方。
  const orbit = $(".map-canvas .orbit");
  const perimeter = orbit.getTotalLength();
  subjects.forEach(({ id, name }, i) => {
    const { x, y } = orbit.getPointAtLength(((i / subjects.length + 0.75) % 1) * perimeter);
    positions.set(id, { x, y });
    const count = relations.filter(r => r.a.subject === id || r.b.subject === id).length;
    filter(id, name, count);
    const node = svg("a", { class: "node s-" + id, href: "#view-" + id, transform: "translate(" + x + " " + y + ")", "aria-label": name + "，" + count + " 条关系" });
    node.append(svg("circle", { class: "node-ring", r: 46 }), svg("circle", { class: "node-disc", r: 39 }),
      svg("text", { class: "node-name", y: -2 }, name), svg("text", { class: "node-count", y: 19 }, count + " 条"));
    $(".map-canvas svg").append(node);
  });
  for (const [pair, count] of pairs) {
    const [a, b] = pair.split(" ").map(id => positions.get(id));
    $(".edges").append(svg("line", { "data-subjects": pair, x1: a.x, y1: a.y, x2: b.x, y2: b.y, "stroke-width": 0.8 + 0.65 * count }));
  }
  function endpoint(point, relationId, role) {
    const td = cell("td");
    const info = endpointDetails(point, points, names, relationId);
    td.append(el("span", info.subject, info.color));
    if (role) td.append(el("small", role, "tool-role"));
    td.append(info.href ? link(info.name, info.href, "kp") : el("span", info.name, "kp"),
      el("span", info.source, "src"));
    return td;
  }
  for (const group of groups) {
    const heading = el("tr", undefined, "ghead");
    heading.setAttribute("role", "row");
    const label = cell("td", "", group.name);
    label.colSpan = 6;
    label.append(el("small", group.description));
    heading.append(label);
    $("tbody").append(heading);
    for (const r of relations.filter(r => r.group === group.id)) {
      const row = el("tr", undefined, "s-" + r.a.subject + " s-" + r.b.subject);
      row.id = "relation/" + r.id;
      row.tabIndex = -1;
      row.setAttribute("role", "row");
      const id = cell("th", "id", r.id);
      id.scope = "row";
      const why = cell("td", "why", r.explanation);
      const ask = el("span", "", "ask");
      ask.append(el("b", "问："), r.question);
      why.append(ask);
      const exploreLink = link("在图上探索", "#explore/" + r.id, "resource-link");
      exploreLink.dataset.secondSubject = r.b.subject;
      why.append(exploreLink);
      for (const path of paths.filter(p => p.relation === r.id)) {
        why.append(link("一起探究 · " + path.title, "#questions/" + path.id, "resource-link"));
      }
      const evidence = cell("td");
      evidence.append(el("span", r.evidence, "ev " + (r.evidence === "原文支撑" ? "ok" : "inf")));
      const [first, second] = orderedEnds(r);
      row.append(id, endpoint(first, r.id, r.toolFrom && "提供方法"), cell("td", "typ", r.type), endpoint(second, r.id, r.toolFrom && "使用方法"), why, evidence);
      $("tbody").append(row);
    }
  }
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
    node.append(el("span", info.subject, info.color));
    if (relation.toolFrom) node.append(el("small", i === 0 ? "提供方法" : "使用方法", "tool-role"));
    node.append(info.href && end.pointId !== currentPoint ? link(info.name, info.href, "kp") : el("strong", info.name, "kp"),
      el("small", info.source, "src"));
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

function renderBooks(data, args, points, byPoint, names, explore) {
  const section = $("#curriculum");
  section.replaceChildren(el("h2", "按教材找"));
  const book = data.books.find(b => b.id === args[0]);
  const subjects = el("nav", "", "book-picker subject-picker");
  subjects.setAttribute("aria-label", "选择学科");
  for (const [id, name] of names) {
    const editions = data.books.filter(b => b.subject === id);
    const first = editions[0];
    if (!first) continue;
    const a = link(name, "#books/" + first.id, "s-" + id);
    a.prepend(el("span", "", "dot"));
    if (!book) a.append(el("small", editions.length + " 册"));
    if (id === book?.subject) a.setAttribute("aria-current", "true");
    subjects.append(a);
  }
  if (!book) {
    subjects.classList.add("bookshelf");
    section.append(el("p", "先选学科，再按册别和课时找知识点。学科按拼音排列。", "section-intro"), subjects);
    return;
  }
  const chapter = book.chapters.find(c => c.number === args[1]) || book.chapters[0];
  const lesson = chapter.lessons.find(l => l.id === args[2]);
  const books = el("nav", "", "book-picker");
  books.setAttribute("aria-label", "选择教材");
  for (const b of data.books) {
    if (b.subject !== book.subject) continue;
    const a = link(b.name, "#books/" + b.id);
    if (b === book) a.setAttribute("aria-current", "true");
    books.append(a);
  }
  section.append(subjects, books);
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
    const entry = chapter.lessons.flatMap(l => l.points).find(p => byPoint.has(p.id));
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
      if (p.source) entry.append(el("small", p.source));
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
    } else if (lesson.points.length && !lesson.points.some(p => byPoint.has(p.id))) {
      article.append(el("p", "这节课的跨学科关系待整理。", "note"));
    }
    if (lesson.pendingRecords?.length) {
      const sources = el("details", undefined, "path-review");
      sources.append(el("summary", "查看待核对的智启记录（" + lesson.pendingRecords.length + " 条）"));
      const list = el("ul");
      for (const record of lesson.pendingRecords) {
        const pre = record.platformPrerequisite;
        list.append(el("li", record.name + " · " + record.platformCode + " · 智启所列前置为第 " + Number(pre.chapter) + " 章《" + pre.name + "》"));
      }
      sources.append(list);
      article.append(sources);
    }
  }
  article.append(el("p", data.source["核对范围"], "note"));
  panel.append(contents, article);
  section.append(panel);
}
function renderLearning(paths, id, points, starters, network) {
  const section = $("#learning");
  section.replaceChildren(el("h2", "从问题学"));
  const path = paths.find(p => p.id === id);
  if (!path) {
    section.append(el("p", "选一个你想弄明白的问题。点左边或右边的学科，都能开始探索。", "section-intro"));
    const list = el("div", undefined, "question-list");
    for (const { title, relation, start } of starters) {
      const edge = network.edges.get(relation);
      const item = el("section", undefined, "question-pair");
      item.append(el("h3", title));
      const choices = el("div", undefined, "question-choices");
      for (const side of [start, start === "a" ? "b" : "a"]) {
        const node = edge[side];
        const a = link(node.subject, exploreHref(relation, side), "s-" + node.subjectId);
        a.setAttribute("aria-label", title + " 从" + node.subject + "出发");
        a.prepend(el("span", "", "dot"));
        choices.append(a);
      }
      item.append(choices);
      list.append(item);
    }
    section.append(list, el("h3", "温度专题"));
    for (const p of paths) {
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
async function start() {
  const [graph, curriculum] = await Promise.all([load("relations"), load("curriculum")]);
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
  renderGraph(graph, curriculum.paths, points, names);
  setupUpdates();
  function explore(pointId, relationId, inBook = true) {
    const node = network.nodes.get(pointId);
    const preferred = node.links.find(l => l.relation.id === relationId)
      || node.links.find(l => l.relation.transferSteps) || node.links[0];
    return pointExplorer(network, node, network.edges.get(preferred.relation.id),
      relation => bookRelation(relation, inBook ? pointId : null, points, names, curriculum.paths), graph.walks);
  }
  const updateFilters = setupFilters(exploreHref);
  const nav = $(".sections");
  function route() {
    const [view, ...args] = location.hash.slice(1).split("/");
    const books = view === "books", learning = view === "questions";
    const edge = view === "explore" && network.edges.get(args[0]);
    $("#graph").hidden = Boolean(books || learning || edge);
    $("#exploration").hidden = !edge;
    $("#curriculum").hidden = !books;
    $("#learning").hidden = !learning;
    for (const a of nav.querySelectorAll("a")) {
      if (a.hash === (books ? "#books" : learning ? "#questions" : edge ? "" : "#graph")) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    if (books) renderBooks(curriculum, args, points, byPoint, names, explore);
    else if (learning) renderLearning(curriculum.paths, args[0], points, graph.starters, network);
    else if (edge) {
      const side = args[1] === "b" ? "b" : "a";
      const other = side === "a" ? "b" : "a";
      const prompt = graph.starters.find(item => item.relation === edge.relation.id);
      const heading = el("div", undefined, "explore-heading");
      heading.append(el("h2", prompt?.title || "从「" + edge[side].name + "」出发"),
        link("改从" + edge[other].subject + "出发", exploreHref(edge.relation.id, other), "resource-link"));
      $("#exploration").replaceChildren(heading, explore(edge[side].id, edge.relation.id, false));
    } else updateFilters();
    const point = books && $('#curriculum .point[aria-current="location"]');
    const target = books ? point || $("#curriculum article") : learning ? $("#learning") : edge ? $("#exploration") : document.getElementById(location.hash.slice(1));
    if (point) point.focus({ preventScroll: true });
    if (target && (books ? args.length >= 3 : args.length || view.startsWith("view-"))) target.scrollIntoView({ block: "start" });
    $("#notes").textContent = books || learning ? ["智启网页记录 " + curriculum.source["智启报告的记录版本"], curriculum.source["智启离线资料"]].filter(Boolean).join("。") :
      "点带下划线的知识点可回到教材。教材情境取自课本中的例子，教学推断是我们根据两科知识设计的联系。部分内容涉及小学和高中。";
  }
  $("main").hidden = false;
  nav.hidden = false;
  $("#loading").hidden = true;
  window.addEventListener("hashchange", route);
  route();
}
start().catch(error => {
  console.error(error);
  $("main").hidden = true;
  $("#loading").hidden = false;
  $("#loading").textContent = "图谱资料加载失败。请确认通过本地预览或网站访问，再刷新重试。";
});
