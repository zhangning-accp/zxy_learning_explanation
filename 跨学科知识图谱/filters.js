export function setupFilters(exploreHref, suggest, setSoundVisible) {
  const nodes = [...document.querySelectorAll(".node")];
  const edges = [...document.querySelectorAll(".edges path")];
  const filters = [...document.querySelectorAll(".filters a")];
  const links = [...nodes, ...filters];
  const subjectKey = link => link.getAttribute("href").slice("#view-".length);
  const names = new Map(nodes.map(node => [subjectKey(node), node.querySelector(".node-name").textContent]));
  const rows = [...document.querySelectorAll("tbody tr:not(.ghead)")];
  const headings = [...document.querySelectorAll(".ghead")];
  const search = document.querySelector(".search input");
  const types = document.querySelector(".type-picker select");
  const chips = document.querySelector(".selection-bar");
  const results = document.querySelector(".show-results");
  const mapHint = document.querySelector("#map-hint span");
  const lineKey = document.querySelector(".line-key");
  const topics = [...document.querySelectorAll(".topics a")];
  const searchable = rows.map(row => [row, row.id.split("/")[1], (row.dataset.topics + " " + row.textContent).toLowerCase()]);
  const status = document.querySelector("#filter-status");
  const clearFilter = document.querySelector(".clear-filter");
  const compareControls = document.querySelector(".compare-controls");
  const compareToggle = document.querySelector("#compare-toggle");
  const compareHint = document.querySelector("#compare-hint");
  const compareShortcut = document.querySelector(".compare-shortcut");
  const chooser = document.querySelector(".chooser");
  const list = document.querySelector(".list");
  const noRelations = document.querySelector(".no-relations");
  let scope;

  function readSelection() {
    const hash = location.hash;
    const available = key => names.has(key) && !filters.find(a => subjectKey(a) === key).hidden;
    const match = hash.match(/^#compare(?:-([a-z]+))?(?:-([a-z]+))?$/);
    if (match) {
      const subjects = [...new Set(match.slice(1).filter(available))];
      return { comparing: true, subjects };
    }

    const subject = hash.slice("#view-".length);
    return { comparing: false, subjects: hash.startsWith("#view-") && available(subject) ? [subject] : [] };
  }

  function lightSky(subjects, preview = false) {
    const relatedSubjects = new Set(subjects);
    for (const edge of edges) {
      if (edge.style.display === "none") {
        edge.classList.remove("is-related", "is-muted");
        continue;
      }
      const endpoints = edge.dataset.subjects.split(" ");
      const related = subjects.length > 0 && subjects.every(key => endpoints.includes(key));
      edge.classList.toggle("is-related", related);
      edge.classList.toggle("is-muted", subjects.length > 0 && !related);
      if (related) endpoints.forEach(key => relatedSubjects.add(key));
    }
    for (const node of nodes) {
      node.classList.toggle("is-muted", subjects.length > 0 && !relatedSubjects.has(subjectKey(node)));
      node.classList.toggle("preview", preview && subjects.includes(subjectKey(node)));
    }
  }

  function filterRows() {
    const { subjects } = readSelection();
    const [first, second] = subjects;
    const query = search.value.trim().toLowerCase();
    const terms = query.split(/\s+/).filter(Boolean);
    const filtered = Boolean(first || query || types.value);
    const label = subjects.map(key => names.get(key)).join("与");
    for (const a of topics) {
      if (a.textContent === query) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
    const topicsAvailable = !scope.stage || scope.stage === "初中";
    document.querySelector(".geometry-intro").hidden = !topicsAvailable || query !== "几何" || !!types.value ||
      !!second || (first && first !== "math");
    document.querySelector(".field").hidden = !topicsAvailable || query !== "运动场" || !!types.value || !!first;
    document.querySelector(".salt").hidden = !topicsAvailable || query !== "盐水" || !!types.value || !!first;
    setSoundVisible(topicsAvailable && query === "声音" && !types.value && !first);
    let count = 0;
    for (const [row, id, text] of searchable) {
      const matches = scope.ids.has(id) && (!types.value || row.dataset.type === types.value)
        && subjects.every(key => row.classList.contains("s-" + key))
        && terms.every(word => text.includes(word));
      row.hidden = !matches;
      if (matches) count++;
    }
    for (const heading of headings) {
      let next = heading.nextElementSibling;
      while (!filtered && next?.hidden && !next.classList.contains("ghead")) next = next.nextElementSibling;
      heading.hidden = filtered || !next || next.classList.contains("ghead");
    }
    noRelations.hidden = count !== 0;
    noRelations.textContent = second && !query && !types.value
      ? label + "暂时没有直接关系，试试换一门学科。"
      : "没有找到匹配的关系，试试换个关键词或清除筛选。";
    list.hidden = count === 0;
    status.textContent = count + " 条";
    chips.hidden = !filtered;
    chips.querySelector("span").textContent = [label, types.value, query && "“" + search.value.trim() + "”"].filter(Boolean).join(" · ");
    results.hidden = !filtered;
    results.textContent = count ? "查看 " + count + " 条关系 ↓" : "暂无匹配，调整筛选 ↓";
    lineKey.hidden = filtered;
  }

  function updateSelection(fromOtherPage = false, selectedScope = scope) {
    if (selectedScope !== scope) {
      scope = selectedScope;
      for (const link of topics) {
        const keyword = link.textContent;
        link.hidden = !searchable.some(([, id, text]) => scope.ids.has(id) && text.includes(keyword));
      }
      document.querySelector(".topics").hidden = topics.every(link => link.hidden);
    }
    const topic = topics.find(a => a.hash === location.hash);
    if (topic) {
      search.value = topic.textContent;
      types.value = "";
    } else if (fromOtherPage || location.hash.startsWith("#relation/") || ["#graph", "#view-all", ""].includes(location.hash)) {
      search.value = types.value = "";
    }
    const { comparing, subjects } = readSelection();
    const [first, second] = subjects;
    lightSky(subjects);
    for (const item of links) {
      const key = subjectKey(item);
      item.classList.toggle("is-compared", comparing && subjects.includes(key));
      if (!comparing && key === first) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    }
    for (const row of rows) {
      if (first && !row.classList.contains("s-" + first)) continue;
      const explore = row.querySelector("[data-second-subject]");
      const side = first === explore.dataset.secondSubject ? "b" : "a";
      explore.href = exploreHref(row.id.split("/")[1], side);
      explore.textContent = first ? "从" + names.get(first) + "出发" : "在图上探索";
    }
    document.querySelector(comparing ? "#compare-toggle" : "#single-toggle").checked = true;
    suggest(subjects, scope);
    compareShortcut.textContent = comparing ? "更换学科" : "两科对照";
    compareHint.textContent = second ? "已选" + names.get(first) + "和" + names.get(second) + "，再点可取消"
      : comparing ? (first ? "已选" + names.get(first) + "，再选一科" : "依次选择想对照的两门学科")
      : first ? "已选" + names.get(first) + "，切换至两科对照可再选一科" : "点选一门学科，查看相关的知识点";
    mapHint.textContent = first || comparing ? compareHint.textContent : "点击学科，看看它和谁有联系";
    filterRows();
  }

  search.addEventListener("input", filterRows);
  types.addEventListener("change", filterRows);
  for (const a of topics) {
    a.addEventListener("click", () => {
      if (a.hash === location.hash) updateSelection();
    });
  }
  function reset() {
    search.value = types.value = "";
    if (location.hash !== "#view-all") location.hash = "view-all";
    else updateSelection();
  }
  clearFilter.addEventListener("click", e => { e.preventDefault(); reset(); });
  document.querySelector(".clear-results").addEventListener("click", reset);

  compareControls.addEventListener("change", () => {
    const { subjects } = readSelection();
    location.hash = compareToggle.checked
      ? ["compare", ...subjects].join("-")
      : "view-" + (subjects[0] || "all");
  });
  compareShortcut.addEventListener("click", () => {
    if (!compareToggle.checked) compareToggle.click();
    chooser.scrollIntoView({ block: "center" });
    compareToggle.focus({ preventScroll: true });
  });

  for (const link of links) {
    link.addEventListener("pointerenter", e => {
      if (e.pointerType !== "mouse") return;
      const { comparing, subjects } = readSelection();
      if (!subjects.length) lightSky([subjectKey(link)], true);
      else if (comparing && subjects.length === 1 && !subjects.includes(subjectKey(link))) {
        lightSky([...subjects, subjectKey(link)], true);
      }
    });
    link.addEventListener("pointerleave", () => lightSky(readSelection().subjects));
    link.addEventListener("click", event => {
      const { comparing, subjects } = readSelection();
      const key = subjectKey(link);
      if (!comparing || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

      event.preventDefault();
      const next = subjects.includes(key) ? subjects.filter(subject => subject !== key) : [...subjects.slice(0, 1), key];
      location.hash = ["compare", ...next].join("-");
    });
  }

  compareControls.hidden = false;
  compareShortcut.hidden = false;
  return updateSelection;
}
