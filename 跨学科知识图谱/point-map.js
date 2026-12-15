import { el, svg } from "./dom.js";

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
