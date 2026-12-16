export function setupFilters(exploreHref) {
  const nodes = [...document.querySelectorAll(".node")];
  const edges = [...document.querySelectorAll(".edges line")];
  const filters = [...document.querySelectorAll(".filters a")];
  const links = [...nodes, ...filters];
  const subjectKey = link => link.getAttribute("href").slice("#view-".length);
  const names = new Map(nodes.map(node => [subjectKey(node), node.querySelector(".node-name").textContent]));
  const rows = [...document.querySelectorAll("tbody tr")];
  const status = document.querySelector("#filter-status");
  const clearFilter = document.querySelector(".clear-filter");
  const compareControls = document.querySelector(".compare-controls");
  const compareToggle = document.querySelector("#compare-toggle");
  const compareHint = document.querySelector("#compare-hint");
  const compareShortcut = document.querySelector(".compare-shortcut");
  const detailsHeading = document.querySelector("#details-heading");
  const list = document.querySelector(".list");
  const noRelations = document.querySelector(".no-relations");

  function readSelection() {
    const hash = location.hash;
    const match = hash.match(/^#compare(?:-([a-z]+))?(?:-([a-z]+))?$/);
    if (match) {
      const subjects = [...new Set(match.slice(1).filter(key => names.has(key)))];
      return { comparing: true, subjects };
    }

    const subject = hash.slice("#view-".length);
    return { comparing: false, subjects: hash.startsWith("#view-") && names.has(subject) ? [subject] : [] };
  }

  function updateSelection() {
    const { comparing, subjects } = readSelection();
    const first = subjects[0];
    const second = subjects[1];
    const activeKey = first || "all";
    const relatedSubjects = new Set(subjects);

    for (const edge of edges) {
      const endpoints = edge.dataset.subjects.split(" ");
      const related = Boolean(first) && subjects.every(key => endpoints.includes(key));
      edge.classList.toggle("is-related", related);
      edge.classList.toggle("is-muted", Boolean(first) && !related);
      if (related) endpoints.forEach(key => relatedSubjects.add(key));
    }

    for (const node of nodes) {
      node.classList.toggle("is-muted", Boolean(first) && !relatedSubjects.has(subjectKey(node)));
    }

    for (const link of links) {
      const key = subjectKey(link);
      link.classList.toggle("is-compared", comparing && subjects.includes(key));
      if (!comparing && key === activeKey) {
        link.setAttribute("aria-current", "true");
      } else {
        link.removeAttribute("aria-current");
      }
    }

    let count = 0;
    for (const row of rows) {
      const matches = !row.classList.contains("ghead") && subjects.every(key => row.classList.contains("s-" + key));
      row.hidden = Boolean(first) && !matches;
      if (matches) {
        count++;
        const explore = row.querySelector("[data-second-subject]");
        const side = first === explore.dataset.secondSubject ? "b" : "a";
        explore.href = exploreHref(row.id.split("/")[1], side);
        explore.textContent = first ? "从" + names.get(first) + "出发" : "在图上探索";
      }
    }

    const empty = Boolean(second) && count === 0;
    noRelations.hidden = !empty;
    list.hidden = empty;
    status.textContent = first ? `${subjects.map(key => names.get(key)).join("与")}，${count} 条关系` : `全部 ${count} 条关系，按主题分组。`;
    clearFilter.hidden = !comparing && !first;
    compareToggle.checked = comparing;
    compareShortcut.textContent = comparing ? "更换学科" : "两科对照";
    compareHint.textContent = "开启后可点选两个学科。";
    if (comparing) {
      compareHint.textContent = first ? `已选${names.get(first)}，再点一科。` : "依次点选两个学科。";
    }
    if (second) {
      compareHint.textContent = `已选${names.get(first)}与${names.get(second)}。再次点击可取消。`;
      detailsHeading.focus({ preventScroll: true });
      detailsHeading.scrollIntoView({ block: "start" });
    }
  }

  compareToggle.addEventListener("change", () => {
    const { subjects } = readSelection();
    location.hash = compareToggle.checked
      ? ["compare", ...subjects].join("-")
      : "view-" + (subjects[0] || "all");
  });
  compareShortcut.addEventListener("click", () => {
    if (!compareToggle.checked) compareToggle.click();
    compareToggle.focus();
  });

  for (const link of links) {
    link.addEventListener("click", event => {
      const { comparing, subjects } = readSelection();
      const key = subjectKey(link);
      if (!comparing || key === "all" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

      event.preventDefault();
      const next = subjects.includes(key) ? subjects.filter(subject => subject !== key) : [...subjects.slice(0, 1), key];
      location.hash = ["compare", ...next].join("-");
    });
  }

  compareControls.hidden = false;
  compareShortcut.hidden = false;
  const mobileLayout = window.matchMedia("screen and (max-width: 48rem)");
  const mapFrame = document.querySelector(".map-frame");
  mobileLayout.addEventListener("change", event => {
    if (!event.matches) mapFrame.open = true;
  });
  return updateSelection;
}
