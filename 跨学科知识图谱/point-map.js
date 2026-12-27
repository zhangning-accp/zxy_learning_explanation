import { el, svg, icon } from "./dom.js";

// 只有共用教材知识点 ID 或已经核对的图谱节点 ID，才跨记录连线。
export function buildNetwork(relations, describe) {
  const nodes = new Map();
  const edges = new Map();
  for (const relation of relations) {
    const pair = ["a", "b"].map(side => {
      const end = relation[side];
      const id = end.pointId || end.nodeId || relation.id + "-" + side;
      if (!nodes.has(id)) nodes.set(id, { id, ...describe(end), subjectId: end.subject, links: [] });
      return nodes.get(id);
    });
    const [a, b] = pair;
    a.links.push({ to: b, relation });
    b.links.push({ to: a, relation });
    edges.set(relation.id, { a, b, relation });
  }
  return { nodes, edges };
}

class KnowledgeMap extends HTMLElement {
  connectedCallback() {
    this.observer = new ResizeObserver(() => this.drawLines());
    this.observer.observe(this.querySelector(".point-board"));
    this.drawLines();
  }
  disconnectedCallback() { this.observer?.disconnect(); }
}
customElements.define("knowledge-map", KnowledgeMap);

// 同层的连线是直线。把一串相连的节点排在一起，避免箭头穿过无关卡片。
// 只改变显示顺序，保留从教材起点查到的最短路径。
function arrangePeers(row) {
  if (row.length < 3) return row;
  const remaining = new Set(row);
  const peers = new Map(row.map(node => [
    node, node.links.map(link => link.to).filter(other => remaining.has(other))
  ]));
  const ordered = [];
  function appendChain(node) {
    while (node && remaining.delete(node)) {
      ordered.push(node);
      node = peers.get(node).find(other => remaining.has(other));
    }
  }
  for (const node of row) if (peers.get(node).length <= 1) appendChain(node);
  for (const node of remaining) appendChain(node);
  return ordered;
}

export function pointExplorer(network, root, initial, details, walks = []) {
  const host = document.createElement("knowledge-map");
  const figure = el("figure", undefined, "point-figure");
  const header = el("figcaption", undefined, "point-map-heading");
  const title = el("strong", "知识点关系图");
  const stats = el("small");
  header.append(title, stats);
  const board = el("div", undefined, "point-board");
  const lines = svg("svg", { class: "point-lines", "aria-hidden": "true" });
  const levels = el("div", undefined, "point-levels");
  board.append(lines, levels);
  const branches = el("div", undefined, "point-branches");
  const hint = el("div", undefined, "point-invite");
  const read = el("button", "看选中的联系 ↓");
  read.type = "button";
  const legend = el("span");
  hint.append(legend, read);
  figure.append(header, board, branches, hint);
  const trail = el("div", undefined, "point-trail");
  trail.setAttribute("aria-live", "polite");
  const panel = el("div", undefined, "point-inspector");
  panel.tabIndex = -1;
  read.addEventListener("click", () => {
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "start" });
  });
  host.append(figure, trail, panel);

  // 固定从本课起点的最短路径。展开分支时，已经看到的知识点仍在图上。
  const parent = new Map([[root, null]]);
  const distance = new Map([[root, 0]]);
  const queue = [root];
  for (const node of queue) {
    for (const edge of node.links) {
      if (parent.has(edge.to)) continue;
      parent.set(edge.to, { node, relation: edge.relation });
      distance.set(edge.to, distance.get(node) + 1);
      queue.push(edge.to);
    }
  }
  const visible = new Set([root, ...root.links.map(l => l.to)]);
  let selected = initial.a === root ? initial.b : initial.a;
  let route = [];
  const buttons = new Map();

  host.drawLines = () => {
    const bounds = board.getBoundingClientRect();
    if (!bounds.width) return;
    const vertical = getComputedStyle(levels).flexDirection === "column";
    const strokes = [];
    for (const { a, b, relation } of network.edges.values()) {
      if (!buttons.has(a) || !buttons.has(b)) continue;
      const peers = distance.get(a) === distance.get(b);
      const aFirst = peers
        ? buttons.get(a).compareDocumentPosition(buttons.get(b)) & Node.DOCUMENT_POSITION_FOLLOWING
        : distance.get(a) < distance.get(b);
      const [from, to] = aFirst ? [a, b] : [b, a];
      const start = buttons.get(from).getBoundingClientRect(), end = buttons.get(to).getBoundingClientRect();
      if (!start.width || !end.width) continue;
      const down = peers ? !vertical : vertical;
      const x1 = (down ? start.left + start.width / 2 : start.right) - bounds.left;
      const x2 = (down ? end.left + end.width / 2 : end.left) - bounds.left;
      const y1 = (down ? start.bottom : start.top + start.height / 2) - bounds.top;
      const y2 = (down ? end.top : end.top + end.height / 2) - bounds.top;
      const x = (x1 + x2) / 2, y = (y1 + y2) / 2;
      const curve = down ? [x1,y,x2,y] : [x,y1,x,y2];
      const g = svg("g", { class: route.includes(relation) ? "lit" : "" });
      g.append(svg("path", { d: "M " + [x1,y1] + " C " + curve + " " + [x2,y2] }));
      if (relation.toolFrom) {
        const provider = relation.toolFrom === "a" ? a : b;
        const forward = from === provider;
        const angle = (down ? 90 : 0) + (forward ? 0 : 180);
        const tip = forward ? [x2,y2] : [x1,y1];
        g.append(svg("polygon", { points: "-4,0 -16,-6 -16,6", transform: "translate(" + tip + ") rotate(" + angle + ")" }));
      }
      g.append(svg("text", { x, y, dy: ".34em", "text-anchor": "middle" }, relation.type));
      if (route.includes(relation)) strokes.push(g);
      else strokes.unshift(g);
    }
    legend.textContent = strokes.some(g => g.querySelector("polygon"))
      ? "箭头从提供方法的知识点指向使用方法的知识点。两端都可以点。"
      : "点一个知识点，看它怎样连到下一科。";
    lines.replaceChildren(...strokes);
  };

  function nodeButton(n) {
    const button = el("button", undefined, "map-point s-" + n.subjectId);
    button.type = "button";
    button.setAttribute("aria-pressed", String(n === selected));
    button.append(el("small", n.subject), el("strong", n.name));
    button.addEventListener("click", () => show(n, true));
    return button;
  }

  function show(node, focus = false) {
      // 两条路同样短时，沿用孩子刚点过的那一条。
      if (distance.get(node) === distance.get(selected) + 1) {
        const next = selected.links.find(link => link.to === node);
        if (next) parent.set(node, { node: selected, relation: next.relation });
      }
    selected = node;
    for (const edge of node.links) visible.add(edge.to);
    const path = [node];
    route = [];
    for (let step = parent.get(node); step; step = parent.get(step.node)) {
      route.unshift(step.relation);
      path.unshift(step.node);
    }
    read.hidden = !route.length;
    const rows = [];
    buttons.clear();
    for (const n of queue) {
      if (!visible.has(n)) continue;
      const depth = distance.get(n);
      (rows[depth] ??= []).push(n);
    }
    const groups = rows.map(row => {
      const group = el("div", undefined, "point-level");
      let previous;
      for (const n of arrangePeers(row)) {
        const button = nodeButton(n);
        if (n.links.some(link => link.to === previous)) button.classList.add("after-peer");
        if (path.includes(n)) button.classList.add("on-path");
        buttons.set(n, button);
        group.append(button);
        previous = n;
      }
      return group;
    });
    levels.classList.toggle("long-path", groups.length > 3);
    levels.replaceChildren(...groups);
    // 窄屏上保留完整路径，分支另排，避免连线和文字相互遮挡。
    const dense = groups.some(group => group.childElementCount > 2);
    figure.classList.toggle("many-branches", dense);
    branches.replaceChildren();
    if (dense) {
      branches.append(el("strong", "还可以点这些知识点"));
      for (const n of buttons.keys()) if (!path.includes(n)) branches.append(nodeButton(n));
    }
    stats.textContent = new Set([...visible].map(n => n.subject)).size + " 个学科 · " + visible.size + " 个知识点";
    trail.replaceChildren(el("strong", "探索路径"), el("span", path.map(n => n.subject + " · " + n.name).join(" › ")));
    panel.replaceChildren();
    if (route.length) {
      panel.append(details(route.at(-1)));
      if (route.length > 1) {
        const review = el("details", undefined, "path-review");
        review.append(el("summary", "把这条路径串起来"));
        const list = el("ol");
        route.forEach((r, i) => {
          const li = el("li");
          const edge = network.edges.get(r.id);
          const symbol = r.toolFrom ? (edge[r.toolFrom] === path[i] ? " → " : " ← ") : " ↔ ";
          li.append(el("strong", path[i].name + symbol + path[i + 1].name), el("p", r.explanation));
          list.append(li);
        });
        review.append(list);
        panel.prepend(review);
        const ids = route.map(r => r.id);
        const walk = walks.find(w => w.relations.length === ids.length &&
          (w.relations.every((id, i) => id === ids[i]) || w.relations.every((id, i) => id === ids[ids.length - 1 - i])));
        if (walk) panel.prepend(el("p", walk.idea, "walk-idea"));
      }
    } else {
      panel.append(el("p", "这是起点。选一个相连的知识点，就能查看它们之间的关系。"));
    }
    host.drawLines();
    if (focus) {
      buttons.get(node).focus({ preventScroll: true });
      if (branches.offsetWidth) board.scrollIntoView({ block: "nearest" });
    }
  }
  show(selected);
  return host;
}

// 把关联密集的学科排在相邻位置。窄屏改用四排，给手指留出足够空间。
const constellation = {
  art:   [9, 32, 12, 11], labor: [25, 12, 36, 9], bio: [49, 11, 62, 11],
  chem:  [71, 15, 88, 10], pe: [91, 25, 89, 36], hist: [33, 40, 24, 31],
  phy:   [62, 43, 66, 38], music: [85, 54, 87, 59], chn: [18, 59, 10, 56],
  geo:   [45, 62, 40, 53], math: [73, 75, 64, 65], it: [92, 85, 88, 83],
  mor:   [8, 83, 15, 81], eng: [30, 86, 38, 85], sci: [55, 87, 62, 88]
};

export function renderSky(subjects, pairs, counts) {
  const canvas = document.querySelector(".map-canvas");
  const sky = canvas.querySelector(".universe");
  const defs = svg("defs");
  sky.prepend(defs);
  const stars = svg("g", { class: "stars", "aria-hidden": true });
  sky.querySelector(".edges").before(stars);
  // 固定星点位置，学科切换或窗口缩放时不会闪烁。
  for (let i = 1; i <= 195; i++) {
    const x = (i * .75487767 % 1) * 100 + "%";
    const y = (i * .56984029 % 1) * 100 + "%";
    const r = i % 17 ? .45 + (i % 6) * .12 : 1.35;
    stars.append(svg("circle", { cx: x, cy: y, r, opacity: .23 + (i % 5) * .13 }));
  }

  const planets = subjects.map(({ id, name }) => {
    const node = svg("a", { class: "node s-" + id, href: "#view-" + id });
    const light = svg("linearGradient", { id: "light-" + id, x2: ".35", y2: "1", class: "s-" + id });
    light.append(svg("stop", { offset: "0" }), svg("stop", { offset: "1" }));
    defs.append(light);
    const disc = svg("g", { class: "planet" });
    const mark = icon(id);
    for (const [key, v] of Object.entries({ x: -13, y: -13, width: 26, height: 26 })) mark.setAttribute(key, v);
    disc.append(svg("circle", { class: "aura", r: 28 }), svg("circle", { class: "node-ring", r: 24 }),
      svg("circle", { r: 22, fill: "url(#light-" + id + ")" }), mark);
    const text = svg("text", { class: "node-name" }, name);
    const title = svg("title");
    node.append(title, svg("circle", { class: "hit", r: 23, fill: "transparent" }), disc, text);
    sky.append(node);
    return { id, name, node, disc, text, title };
  });
  const byId = new Map(planets.map(p => [p.id, p]));
  const edges = [...pairs.keys()].map(pair => {
    const [a, b] = pair.split(" ");
    const line = svg("path", { "data-subjects": pair });
    sky.querySelector(".edges").append(line);
    return { pair, a: byId.get(a), b: byId.get(b), line };
  });

  // 保留节点和连线，切换学段时筛选器绑定的鼠标、键盘事件仍然有效。
  let visible, center;
  function updateSky(nextPairs, nextCounts) {
    for (const p of planets) {
      p.count = nextCounts.get(p.id) || 0;
      p.links = [];
      p.node.style.display = p.count ? "" : "none";
      p.title.textContent = p.name + "，" + p.count + " 条关系";
      p.node.setAttribute("aria-label", p.title.textContent);
    }
    for (const { pair, a, b, line } of edges) {
      const count = nextPairs.get(pair);
      line.style.display = count ? "" : "none";
      if (!count) continue;
      line.setAttribute("stroke-width", .55 + .54 * Math.sqrt(count));
      a.links.push({ to: b });
      b.links.push({ to: a });
    }
    visible = planets.filter(p => p.count);
    center = null;
    // 学科较少时让相连的节点相邻，连接过半学科的节点放到中间。
    if (visible.length < planets.length) {
      center = visible.find(p => p.links.length > visible.length / 2);
      visible = arrangePeers(visible.filter(p => p !== center));
      if (center) visible.push(center);
    }
    layout(canvas.getBoundingClientRect());
  }

  function layout({ width, height }) {
    if (!width || !height) return;
    const narrow = width < 530, positions = new Map();
    const unit = Math.min(1.34, Math.max(.72, Math.min(width / 790, height / 410)));
    const full = visible.length === planets.length;
    const ringSize = visible.length - (center ? 1 : 0);
    visible.forEach(({ id, node, disc, text, count }, i) => {
      const coords = full ? constellation[id] : null;
      const angle = (i - 1) / ringSize * 2 * Math.PI - Math.PI / 2;
      const [u, v] = coords ? coords.slice(narrow ? 2 : 0) : id === center?.id
        ? [50, 50] : [50 + 34 * Math.cos(angle), 50 + 33 * Math.sin(angle)];
      const x = width * u / 100, y = (height - 12) * v / 100;
      const scale = (narrow ? .79 : unit) * (.89 + Math.sqrt(count) * .049);
      positions.set(id, { x, y, radius: 24 * scale });
      node.setAttribute("transform", "translate(" + x + " " + y + ")");
      disc.setAttribute("transform", "scale(" + scale + ")");
      text.setAttribute("y", 24 * scale + (narrow ? 16 : 20));
    });
    for (const { a, b, line } of edges) {
      if (line.style.display === "none") continue;
      const from = positions.get(a.id), to = positions.get(b.id);
      const dx = to.x - from.x, dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      // 直线经过第三个学科时绕开它，避免看起来像是多了一条关系。
      let bend = 0;
      for (const [key, p] of positions) {
        if (key === a.id || key === b.id) continue;
        const t = ((p.x - from.x) * dx + (p.y - from.y) * dy) / (length * length);
        if (t <= .08 || t >= .92) continue;
        const d = ((p.x - from.x) * dy - (p.y - from.y) * dx) / length;
        const gap = p.radius + 6 - Math.abs(d);
        if (gap > 0 && gap > Math.abs(bend)) bend = d < 0 ? -gap : gap;
      }
      const mx = from.x + dx / 2 - 2.6 * bend * dy / length;
      const my = from.y + dy / 2 + 2.6 * bend * dx / length;
      line.setAttribute("d", "M" + from.x + " " + from.y + " Q" + mx + " " + my + " " + to.x + " " + to.y);
    }
  }
  updateSky(pairs, counts);
  const resize = new ResizeObserver(([entry]) => layout(entry.contentRect));
  resize.observe(canvas);

  const frame = document.querySelector(".map-frame");
  const dialog = document.querySelector(".sky-view");
  const expand = frame.querySelector(".enlarge");
  frame.querySelector("summary").addEventListener("click", e => {
    if (dialog.open) e.preventDefault();
  });
  function setExpanded(on) {
    expand.title = on ? "退出放大" : "放大图谱";
    expand.setAttribute("aria-label", expand.title);
    expand.replaceChildren(icon(on ? "shrink" : "expand"));
  }
  expand.addEventListener("click", () => {
    if (dialog.open) return dialog.close();
    frame.open = true;
    dialog.append(frame);
    setExpanded(true);
    dialog.showModal();
    expand.focus();
  });
  dialog.addEventListener("close", () => {
    document.querySelector(".overview").prepend(frame);
    setExpanded(false);
    expand.focus({ preventScroll: true });
  });
  frame.querySelector(".show-results").addEventListener("click", event => {
    event.preventDefault();
    if (dialog.open) dialog.close();
    requestAnimationFrame(() => {
      const details = document.getElementById("details-heading");
      details.focus({ preventScroll: true });
      details.scrollIntoView({ block: "start" });
    });
  });
  return updateSky;
}
