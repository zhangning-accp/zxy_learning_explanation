export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function link(text, href, className) {
  const node = el("a", text, className);
  node.href = href;
  return node;
}
export function svg(tag, attributes = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

// 同一个图标用于关系图、学科筛选和知识点，靠形状也能区分相近的颜色。
const glyphs = {
  math: "M3 20V4l17 16H3Zm5-5v-1l1 1H8Zm-5-5h2m-2 5h2m3 5v-2m5 2v-2M12.5 5.5l6 6M13 4l1-1a1 1 0 0 1 1.5 0L22 9.5 22 13l-3.5-.5Z",
  geo: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20ZM4.7 5.8Q12 9 19.3 5.8M4.7 18.2Q12 15 19.3 18.2",
  phy: "M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0ZM20.8 3.2a12.4 4.5-45 1 1-17.6 17.6A12.4 4.5-45 1 1 20.8 3.2Zm0 17.6a12.4 4.5 45 1 1-17.6-17.6 12.4 4.5 45 1 1 17.6 17.6Z",
  chem: "M8 3h8m-6 0v7l-6 9a1.5 1.5 0 0 0 1.3 2h13.4a1.5 1.5 0 0 0 1.3-2l-6-9V3M7 14c4-2 5 2 10 0M10 17.5h.1m3.5.5h.15",
  bio: "M6 18C-2 5 16 7 21 2c1 11-1 20-12 18M3 22 16 10m-6 5V11m3 1h4",
  sci: "m10 3 5 2-4 10-5-2L10 3Zm0 0 1-2 5 2-1 2M7 14l-1 2m-3 1h9m1-9a6.5 6.5 0 1 1-6 10M5 21h16",
  hist: "m2 8 10-5 10 5H2Zm3 3v6m4.65-6v6m4.7-6v6M19 11v6M3 19h18M2 22h20",
  chn: "M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14M5.5 9h3m-3 4h3M16 9h3m-3 4h3",
  mor: "M12 2v18M5 21h14M3 6l18-2M5 6l-3.5 8h7L5 6Zm14-2-3.5 8h7L19 4ZM2 14q3 4 6 0m8-2q3 4 6 0",
  it: "M8 7 2 12l6 5m8-10 6 5-6 5M14 4l-4 16",
  eng: "M1.5 19 7 5l5.5 14M3.5 14h7M22 11v8m0-4a3.5 4 0 1 1-7 0 3.5 4 0 1 1 7 0",
  labor: "m8 5 2-2h4l2 2v2H8V5Zm-4 2h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm-2 6h8m4 0h8m-12-2h4v4h-4Z",
  music: "M9 17V5l12-3v13M9 9l12-3M9 17.5a3.5 3 0 1 1-7 1 3.5 3 0 1 1 7-1Zm12-3a3.5 3 0 1 1-7 1 3.5 3 0 1 1 7-1Z",
  art: "M12 2a10 10 0 1 0 0 20c2 0 2.5-1.6 1.7-3.1-1.4-2.7 1.2-4.2 3.2-3.9 7.8 1 6.4-13-4.9-13ZM7 9a.9.9 0 1 0 .1 0ZM12 6.5a.9.9 0 1 0 .1 0ZM17 8a.9.9 0 1 0 .1 0ZM6 14a.9.9 0 1 0 .1 0Z",
  pe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM5 5l14 14M5 19 19 5M2.5 9Q12 11 15 2.5M9 21.5Q11 12 21.5 9",
  network: "M13 6.5 18 15M6 15l5-8.5M9 18h6M15 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0ZM8 18a3 3 0 1 0-6 0 3 3 0 1 0 6 0ZM22 18a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z",
  book: "M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14",
  bulb: "M9 17c0-3-4-4-4-8a7 7 0 1 1 14 0c0 4-4 5-4 8H9Zm1 4h4M12 17v-6l-2-2m2 2 2-2",
  history: "M3 11a9 9 0 1 1 2.5 7.3M3 5v6h6M12 7v5l3 2",
  expand: "M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5",
  shrink: "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
  pointer: "M10 4v9l-3-2a2 2 0 0 0-3 2l6 8h8l2-5V9l-7-2V4a1.5 1.5 0 0 0-3 0ZM3 3l2 2m1-4 1 2M2 7h3",
  filter: "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 1 4 0 2 2 0 0 1-4 0Zm6 10a2 2 0 1 1 4 0 2 2 0 0 1-4 0Z",
  one: "M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Z",
  compare: "M1.5 12a6.5 6.5 0 1 1 13 0 6.5 6.5 0 1 1-13 0Zm8 0a6.5 6.5 0 1 1 13 0 6.5 6.5 0 1 1-13 0Z",
  reset: "M3 5v6h6M3 11a9 9 0 1 1 2 7",
  spark: "m10 4 2.5 6.5L19 13l-6.5 2.5L10 22l-2.5-6.5L1 13l6.5-2.5Z M19 1v6m-3-3h6",
  shuffle: "M3 10a9 9 0 0 1 16-4l2 3M21 4v5h-5M3 15l2 3a9 9 0 0 0 16-4M3 20v-5h5",
  search: "M18 10.5a7.5 7.5 0 1 0-15 0 7.5 7.5 0 0 0 15 0ZM16 16l5 5",
  stack: "M2 7 12 2l10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5",
  chevron: "m6 9 6 6 6-6", right: "m9 5 7 7-7 7"
};

export function icon(key) {
  const glyph = svg("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true",
    fill: "none", stroke: "currentColor", "stroke-width": 1.85, "stroke-linecap": "round", "stroke-linejoin": "round" });
  glyph.append(svg("path", { d: glyphs[key] || glyphs.network }));
  return glyph;
}
