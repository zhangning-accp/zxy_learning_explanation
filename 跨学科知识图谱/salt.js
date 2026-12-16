import { el } from "./dom.js";

// 20 ℃ 食盐水的近似平衡模型。水每次变化 25 克，容量随之变化 9 克。
function balance(water, salt) {
  const dissolved = Math.min(water * 36 / 100, salt);
  return { water, salt, dissolved, solid: salt - dissolved };
}

function clue(action, before, now) {
  const { water, salt, dissolved, solid } = now;
  if (!water) return ["K367", "水都走了，什么留在杯底？",
    "杯里只剩 " + salt + " 克固体盐，已经没有盐水了。加点水，再看看盐粒。"];
  if (action === "stir") return ["K362", "搅一搅，能让更多盐溶进去吗？",
    "搅拌能让盐溶得快些。水量和温度相同，等得足够久，最后能溶的量一样。" +
    (solid ? "想让杯底的盐再溶一些？试试加水。" : "试着再加点盐，看看什么时候会剩下盐粒。")];
  if (action === "water") {
    if (before.solid) return ["K366", "没捞走盐，杯底怎么少了？",
      "多了 25 克水，又有 " + (before.solid - solid) + " 克盐溶了。杯里一共还是 " + salt + " 克盐。"];
    return ["K373", "盐没少，怎么变淡了？",
      "盐还是 " + salt + " 克。加水后，盐水的总质量变大了，同样多的盐占的比例就小了。"];
  }
  if (action === "evaporate") {
    if (solid > before.solid) return ["K367", "水还没干，盐粒怎么就出来了？",
      "水少了，能溶的盐也少了。这次有 " + (solid - before.solid) + " 克盐从水里结晶出来。"];
    return ["K354", "没加盐，汤怎么变咸了？",
      "蒸发带走了水，盐留在杯里。同样多的盐，占剩下这杯盐水的比例更大了。"];
  }
  if (solid) return ["K371", "杯底的 " + solid + " 克盐，算进盐水吗？",
    "加了 " + salt + " 克盐，只溶了 " + dissolved + " 克。所以盐水重 " + water + " ＋ " +
    dissolved + " ＝ " + (water + dissolved) + " 克。搅一搅，杯底的盐会变少吗？"];
  return ["K361", "盐粒看不见了，秤能找到它吗？",
    water + " 克水加 " + salt + " 克盐，秤一秤，盐水正好重 " + (water + salt) +
    " 克。继续加盐，看看杯底什么时候会出现盐粒。"];
}

export function setupSalt(network, questionChoices) {
  const desk = document.querySelector(".salt");
  const find = selector => desk.querySelector(selector);
  const liquid = find("#salt-water");
  const initial = balance(100, 10);
  let state = initial;

  function show(action, next) {
    const [key, question, reason] = clue(action, state, next);
    state = next;
    const { water, salt, solid, dissolved } = state;
    const total = water + dissolved;
    find("#salt-water-mass").textContent = water + " 克";
    find("#salt-dissolved").textContent = dissolved + " 克";
    find("#salt-solid").textContent = solid + " 克";
    find("#salt-prompt").textContent = question;
    find("#salt-reason").textContent = reason;
    find("#salt-ratio").textContent = water
      ? "盐的质量分数　" + dissolved + " ÷ " + total + " ≈ " + (100 * dissolved / total).toFixed(1) + "%"
      : "没有溶液，不能算溶液的质量分数";
    find('[data-action="salt"]').disabled = salt >= 80;
    find('[data-action="water"]').disabled = water >= 200;
    find('[data-action="evaporate"]').disabled = find('[data-action="stir"]').disabled = !water;

    const y = 123 - water * .45;
    liquid.style.display = water ? "" : "none";
    liquid.querySelector("ellipse").setAttribute("cy", y);
    liquid.querySelector("path").setAttribute("d", "M30 " + y + "V128q0 12 56 12t56-12V" + y + "Z");
    const peak = 125 - Math.sqrt(solid) * 4;
    find("#salt-grains").setAttribute("d", solid ?
      "M42 131Q60 127 75 " + peak + "l9 3 13-6Q120 126 130 131Q90 144 42 131Z" : "");
    if (action === "stir" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      liquid.querySelector("ellipse").animate(
        { transform: ["translateY(0)", "translateY(-4px)", "translateY(3px)", "translateY(0)"] },
        { duration: 320, iterations: 2 });
    }

    const edge = network.edges.get(key);
    const start = edge.relation.toolFrom || "a";
    const pair = questionChoices(edge, question, start);
    for (const side of [start, start === "a" ? "b" : "a"]) {
      const node = edge[side];
      const a = side === start ? pair.firstElementChild : pair.lastElementChild;
      a.replaceChildren(el("small", node.subject), el("strong", node.name));
      a.setAttribute("aria-label", "从" + node.subject + "的「" + node.name + "」出发");
    }
    const bridge = el("span", edge.relation.type);
    bridge.append(el("b", edge.relation.toolFrom ? "⟶" : "—"));
    pair.firstElementChild.after(bridge);
    find("#salt-link").replaceChildren(pair);
  }

  const actions = {
    salt: () => balance(state.water, state.salt + 10),
    water: () => balance(state.water + 25, state.salt),
    evaporate: () => balance(state.water - 25, state.salt),
    stir: () => state,
    reset: () => initial
  };
  for (const button of desk.querySelectorAll("[data-action]")) {
    button.addEventListener("click", () => {
      const action = button.dataset.action;
      show(action, actions[action]());
    });
  }
  show("reset", initial);
}
