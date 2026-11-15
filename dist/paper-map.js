(() => {
  const source = document.getElementById("paper-map-data");
  const form = document.getElementById("paper-map-filters");
  if (!source || !form) return;

  const papers = JSON.parse(source.textContent);
  const entries = document.getElementById("map-entries");
  const count = document.getElementById("map-count");
  const empty = document.getElementById("map-empty");
  const reset = document.getElementById("map-reset");
  const controls = Object.fromEntries(["query", "venue", "stage", "topic", "sort"].map((name) => [name, document.getElementById(`map-${name}`)]));
  const rows = new Map([...entries.querySelectorAll(".map-entry")].map((row) => [row.dataset.paperId, row]));
  const fold = (value) => String(value ?? "").normalize("NFKC").toLocaleLowerCase();
  const searchIndex = new Map(papers.map((paper) => [paper.slug, fold([
    paper.title, paper.year, paper.venue, paper.summary, paper.pros, paper.cons,
    paper.thoughts, paper.stage, ...(paper.status || []), ...(paper.authors || []), ...(paper.topics || []),
  ].join(" "))]));
  let searchTimer;
  let currentOrder = [...rows.keys()].join("\u0000");

  function setExpanded(button, expanded) {
    const notes = document.getElementById(button.getAttribute("aria-controls"));
    if (!notes) return;
    notes.hidden = !expanded;
    button.setAttribute("aria-expanded", String(expanded));
    button.setAttribute("aria-label", expanded ? "收起阅读批注" : "展开阅读批注");
    button.querySelector(".map-expand-symbol").textContent = expanded ? "−" : "+";
  }

  for (const button of entries.querySelectorAll(".map-expand")) {
    setExpanded(button, false);
    button.hidden = false;
  }
  entries.addEventListener("click", (event) => {
    const button = event.target.closest(".map-expand");
    if (button) setExpanded(button, button.getAttribute("aria-expanded") !== "true");
  });

  function readLocation() {
    const params = new URLSearchParams(location.search);
    controls.query.value = (params.get("q") || "").slice(0, 200);
    for (const key of ["venue", "stage", "topic", "sort"]) {
      const value = params.get(key) || (key === "sort" ? "year-desc" : "");
      controls[key].value = [...controls[key].options].some((option) => option.value === value)
        ? value : (key === "sort" ? "year-desc" : "");
    }
  }

  function writeLocation() {
    const url = new URL(location.href);
    const values = { q: controls.query.value.trim(), venue: controls.venue.value, stage: controls.stage.value, topic: controls.topic.value, sort: controls.sort.value === "year-desc" ? "" : controls.sort.value };
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== location.href) history.pushState(null, "", url.href);
  }

  function applyFilters() {
    const terms = fold(controls.query.value.trim()).split(/\s+/u).filter(Boolean);
    const ordered = [...papers].sort((a, b) => {
      if (controls.sort.value === "title") return a.title.localeCompare(b.title, "en");
      if (!a.year || !b.year) return Number(Boolean(b.year)) - Number(Boolean(a.year)) || a.title.localeCompare(b.title, "en");
      const years = Number(a.year) - Number(b.year);
      return (controls.sort.value === "year-asc" ? years : -years) || a.title.localeCompare(b.title, "en");
    });
    let visible = 0;
    for (const paper of ordered) {
      const row = rows.get(paper.slug);
      if (!row) continue;
      const matches = terms.every((term) => searchIndex.get(paper.slug).includes(term))
        && (!controls.venue.value || paper.venue === controls.venue.value)
        && (!controls.stage.value || paper.stage === controls.stage.value)
        && (!controls.topic.value || (paper.topics || []).includes(controls.topic.value));
      row.hidden = !matches;
      if (matches) visible += 1;
    }
    const nextOrder = ordered.map((paper) => paper.slug).join("\u0000");
    if (nextOrder !== currentOrder) {
      for (const paper of ordered) if (rows.has(paper.slug)) entries.append(rows.get(paper.slug));
      currentOrder = nextOrder;
    }
    count.textContent = visible === papers.length ? `${visible} 篇论文` : `${visible} / ${papers.length} 篇论文`;
    empty.hidden = visible !== 0;
    reset.hidden = !(controls.query.value.trim() || controls.venue.value || controls.stage.value || controls.topic.value || controls.sort.value !== "year-desc");
  }

  function clearFilters() {
    clearTimeout(searchTimer);
    controls.query.value = "";
    for (const key of ["venue", "stage", "topic"]) controls[key].value = "";
    controls.sort.value = "year-desc";
    applyFilters();
    writeLocation();
    controls.query.focus();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(searchTimer);
    applyFilters();
    writeLocation();
  });
  controls.query.addEventListener("input", () => {
    clearTimeout(searchTimer);
    applyFilters();
    searchTimer = setTimeout(writeLocation, 250);
  });
  controls.query.addEventListener("change", () => {
    clearTimeout(searchTimer);
    // Input already updated the list. Reordering on blur can cancel a link click.
    writeLocation();
  });
  for (const key of ["venue", "stage", "topic", "sort"]) controls[key].addEventListener("change", () => {
    clearTimeout(searchTimer);
    applyFilters();
    writeLocation();
  });
  reset.addEventListener("click", clearFilters);
  document.getElementById("map-empty-reset").addEventListener("click", clearFilters);
  addEventListener("popstate", () => {
    clearTimeout(searchTimer);
    readLocation();
    applyFilters();
  });
  readLocation();
  applyFilters();
  form.hidden = false;
})();
