import { el, link, icon } from "./dom.js";

// 关系按任一端入选。深入看另一学段的教材时，沿用原来的锚点并同步筛选。
export function setupStages({ books, progressions }, points, network, route) {
  const buttons = [...document.querySelectorAll(".stages button")];
  const labels = buttons.map(button => button.value);
  const scopes = new Map();
  function scopeFor(stage) {
    if (!scopes.has(stage)) {
      const edges = [...network.edges.values()].filter(e => !stage || e.a.stage === stage || e.b.stage === stage);
      const relations = edges.map(e => e.relation);
      const ids = new Set(relations.map(r => r.id));
      const editions = books.filter(b => !stage || b.stage === stage);
      if (stage) editions.sort((a, b) => (a.grade ?? 10) - (b.grade ?? 10));
      scopes.set(stage, { stage, ids, relations, editions, edges });
    }
    return scopes.get(stage);
  }
  function change(stage, grade, hash, replace = false) {
    const url = new URL(location.href);
    if (stage) url.searchParams.set("stage", stage);
    else url.searchParams.delete("stage");
    if (grade) url.searchParams.set("grade", grade);
    else url.searchParams.delete("grade");
    url.hash = hash;
    if (replace) history.replaceState(null, "", url);
    else if (url.href !== location.href) {
      history.pushState(null, "", url);
      route();
    }
  }
  for (const button of buttons) button.addEventListener("click", () => {
    const [view, topic] = location.hash.slice(1).split("/");
    if (view !== "math" && button.getAttribute("aria-pressed") === "true") return;
    const hash = view === "math" ? (topic ? "math/" + topic : "math") : ["questions", "books"].includes(view) ? view : "graph";
    change(button.value, null, hash);
  });
  return function readScope(view, id, step) {
    const search = new URLSearchParams(location.search);
    const selected = search.get("stage") || "";
    let stage = labels.includes(selected) ? selected : "";
    let grade = Number(search.get("grade")) || 0;
    const target = view === "math" && progressions.find(t => t.id === id)?.steps[Number(step) - 1];
    const book = target ? points.get(target.point).book : view === "books" && books.find(b => b.id === id);
    if (stage && book && book.stage !== stage) {
      stage = book.stage;
      grade = 0;
    }
    if (["relation", "explore"].includes(view) && !scopeFor(stage).ids.has(id)) stage = "";
    const scope = scopeFor(stage);
    if (!stage || !scope.editions.some(b => b.grade === grade) || (book?.grade && book.grade !== grade)) grade = 0;
    if (stage !== selected || (search.has("grade") && !grade)) change(stage, grade, location.hash, true);
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.value === stage));
    const math = document.querySelector(".math-entry");
    if (view === "math") math.setAttribute("aria-current", "page");
    else math.removeAttribute("aria-current");
    math.hidden = !progressions.length;
    document.querySelector(".stage-note").textContent = view === "math" ? "选择学段，跳到这一段的第一步" :
      !stage ? "跨学段的联系，在两边都能找到" :
      view === "books" ? stage + " · 已收录 " + scope.editions.length + " 册" :
      "从" + stage + "出发，也能看到相连的其他学段";
    return { scope, grade, pickGrade: n => change(stage, n, "books") };
  };
}

export function gradePicker(editions, grade, pickGrade) {
  const grades = [...new Set(editions.map(b => b.grade).filter(Boolean))].sort((a, b) => a - b);
  const group = el("div", undefined, "grades");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "选择年级");
  for (const n of [0, ...grades]) {
    const button = el("button", n ? "一二三四五六七八九"[n - 1] + "年级" : "全部年级");
    button.type = "button";
    button.setAttribute("aria-pressed", String(n === grade));
    button.addEventListener("click", () => pickGrade(n));
    group.append(button);
  }
  return group;
}

function stepHref(trail, index) {
  return "#math/" + trail.id + "/" + (index + 1);
}

export function addMathLinks(entry, points, trails) {
  const ids = new Set(points.map(p => p.id));
  for (const trail of trails) {
    const i = trail.steps.findIndex(step => ids.has(step.point));
    if (i < 0) continue;
    const a = link("", stepHref(trail, i), "to-math");
    a.append(icon("math"), el("span", "数学进阶 · " + trail.title), icon("right"));
    entry.append(a);
  }
}

export function mathTopics(trails, points, stage, grade = 0) {
  const group = el("div", undefined, "math-topics");
  for (const trail of trails) {
    const first = trail.steps.findIndex(step => {
      const { book } = points.get(step.point);
      return (!stage || book.stage === stage) && (!grade || book.grade === grade);
    });
    if (first < 0) continue;
    const a = link("", stepHref(trail, first));
    a.append(el("small", trail.topic), el("strong", trail.title), icon("right"));
    group.append(a);
  }
  const box = el("section", undefined, "math-shelf");
  if (group.childElementCount) box.append(el("h3", "数学进阶"), group);
  return box;
}

// 一条进阶复用各册里的点。学段只决定从哪一步读起，不截断前后的知识。
export function renderMath(section, trails, points, [id, step], stage) {
  const trail = trails.find(t => t.id === id) || trails[0];
  const themes = el("nav", undefined, "math-themes");
  themes.setAttribute("aria-label", "数学主题");
  for (const t of trails) {
    const a = link(t.topic, "#math/" + t.id);
    if (t === trail) a.setAttribute("aria-current", "page");
    themes.append(a);
  }
  const steps = trail.steps.map(s => ({ ...points.get(s.point), text: s.text }));
  const selected = steps[Number(step) - 1] ? Number(step) - 1 : Math.max(0, steps.findIndex(s => s.book.stage === stage));
  const { point, text, book, chapter, lesson, href } = steps[selected];
  const panel = el("div", undefined, "math-panel");
  const head = el("div", undefined, "math-head");
  head.append(el("span", trail.topic + "  /  第 " + (selected + 1) + " 步，共 " + steps.length + " 步"), el("h2", trail.title));
  const chain = el("nav", undefined, "math-steps");
  chain.setAttribute("aria-label", "选择知识点");
  for (const [i, s] of steps.entries()) {
    const a = link("", stepHref(trail, i));
    const label = s.book.grade ? "一二三四五六七八九"[s.book.grade - 1] + "年级" : s.book.stage;
    a.append(el("span", i + 1), el("strong", label), el("small", s.point.mapName || s.point.name));
    a.setAttribute("aria-label", "第 " + (i + 1) + " 步，" + label + "，" + s.point.name);
    if (i === selected) a.setAttribute("aria-current", "step");
    chain.append(a);
  }
  head.append(chain);
  const example = el("div", undefined, "math-example");
  example.setAttribute("aria-live", "polite");
  const title = el("h3");
  title.append(el("span", book.stage), point.mapName || point.name);
  const toBook = link("", href, "to-book");
  toBook.append(icon("book"), el("span", [book.name, chapter.name, lesson.name].filter(Boolean).join(" · ")), icon("right"));
  example.append(title, el("p", text), toBook);
  const actions = el("nav", undefined, "math-actions");
  if (selected) actions.append(link("← 上一步", stepHref(trail, selected - 1)));
  if (selected < steps.length - 1) actions.append(link("下一步 →", stepHref(trail, selected + 1)));
  else actions.append(link("回到第一步", stepHref(trail, 0)));
  example.append(actions);
  panel.append(head, example);
  const layout = el("div", undefined, "math-layout");
  layout.append(themes, panel);
  section.replaceChildren(el("h2", "数学进阶"), el("p", "选个问题，看小学到高中的解法怎样变化。", "section-intro"), layout);
}
