(() => {
  "use strict";

  const THEME_KEY = "kugai-theme";
  const FONT_KEY = "kugai-font";
  const root = document.documentElement;

  function applyTheme(theme) {
    const dark = theme === "dark";
    root.dataset.theme = dark ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? "#181816" : "#fdfcf9";
    document.querySelectorAll("[data-toggle-theme]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(dark));
      btn.textContent = dark ? "浅色" : "暗色";
      btn.title = dark ? "切换到浅色纸面模式" : "切换到暗色护眼模式";
    });
  }

  function applyFont(font) {
    const sans = font === "sans";
    root.dataset.font = sans ? "sans" : "serif";
    document.querySelectorAll("[data-toggle-font]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(sans));
      btn.textContent = sans ? "衬线" : "无衬线";
      btn.title = sans ? "切换到衬线阅读字体" : "切换到无衬线阅读字体";
    });
  }

  try {
    applyTheme(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");
    applyFont(localStorage.getItem(FONT_KEY) === "sans" ? "sans" : "serif");
  } catch {
    applyTheme("light");
    applyFont("serif");
  }

  document.addEventListener("click", (event) => {
    const themeBtn = event.target.closest("[data-toggle-theme]");
    if (themeBtn) {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage errors.
      }
      return;
    }

    const fontBtn = event.target.closest("[data-toggle-font]");
    if (fontBtn) {
      const next = root.dataset.font === "sans" ? "serif" : "sans";
      applyFont(next);
      try {
        localStorage.setItem(FONT_KEY, next);
      } catch {
        // Ignore storage errors.
      }
      return;
    }

    const copyBtn = event.target.closest(".code-copy-btn");
    if (copyBtn) {
      const pre = copyBtn.closest(".code-block")?.querySelector("pre");
      const text = pre?.innerText || "";
      if (!text) return;
      navigator.clipboard?.writeText(text).then(
        () => {
          copyBtn.textContent = "已复制";
          copyBtn.classList.add("is-copied");
          setTimeout(() => {
            copyBtn.textContent = "复制";
            copyBtn.classList.remove("is-copied");
          }, 1600);
        },
        () => {
          copyBtn.textContent = "复制失败";
        },
      );
    }
  });

  // Reading progress bar on article pages
  const progressBar = document.querySelector(".reading-progress-bar");
  const articleBody = document.querySelector(".article-body");
  if (progressBar && articleBody) {
    let raf = null;
    const updateProgress = () => {
      raf = null;
      const rect = articleBody.getBoundingClientRect();
      const total = Math.max(1, articleBody.offsetHeight - window.innerHeight * 0.65);
      const passed = Math.max(0, -rect.top + window.innerHeight * 0.15);
      const pct = Math.max(0, Math.min(100, (passed / total) * 100));
      progressBar.style.width = `${pct.toFixed(2)}%`;
    };
    const schedule = () => {
      if (raf === null) raf = requestAnimationFrame(updateProgress);
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    updateProgress();
  }

  // Notes archive filtering & search
  const notesFilter = document.getElementById("notes-filter");
  const notesList = document.querySelector(".notes-page .post-list");
  if (notesFilter && notesList) {
    const items = [...notesList.querySelectorAll(".post-item")];
    const tabs = [...notesFilter.querySelectorAll("[data-series-filter]")];
    const searchInput = document.getElementById("notes-search");
    const countLabel = document.getElementById("notes-count");
    const emptyState = document.getElementById("notes-empty");
    const resetBtn = document.getElementById("notes-reset");
    let activeSeries = "";

    const fold = (value) => String(value ?? "").normalize("NFKC").toLowerCase();

    function applyNotesFilter(updateUrl = false) {
      const query = fold(searchInput?.value.trim() || "");
      const terms = query ? query.split(/\s+/u) : [];
      let visible = 0;

      for (const item of items) {
        const series = item.dataset.series || "";
        const haystack = fold(item.textContent);
        const matches =
          (!activeSeries || series === activeSeries) &&
          terms.every((term) => haystack.includes(term));
        item.hidden = !matches;
        if (matches) visible += 1;
      }

      tabs.forEach((tab) => {
        const selected = tab.dataset.seriesFilter === activeSeries;
        tab.classList.toggle("is-active", selected);
        tab.setAttribute("aria-pressed", String(selected));
      });

      if (countLabel) {
        countLabel.textContent =
          visible === items.length ? `共 ${visible} 篇` : `显示 ${visible} / ${items.length} 篇`;
      }
      if (emptyState) emptyState.hidden = visible !== 0;

      if (updateUrl) {
        const url = new URL(location.href);
        if (activeSeries) url.searchParams.set("series", activeSeries);
        else url.searchParams.delete("series");
        if (query) url.searchParams.set("q", searchInput.value.trim());
        else url.searchParams.delete("q");
        history.replaceState(null, "", url.href);
      }
    }

    const params = new URLSearchParams(location.search);
    const initialSeries = params.get("series") || "";
    if (tabs.some((tab) => tab.dataset.seriesFilter === initialSeries)) {
      activeSeries = initialSeries;
    }
    if (searchInput && params.get("q")) {
      searchInput.value = params.get("q").slice(0, 120);
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        activeSeries = tab.dataset.seriesFilter || "";
        applyNotesFilter(true);
      });
    });

    searchInput?.addEventListener("input", () => applyNotesFilter(true));
    resetBtn?.addEventListener("click", () => {
      activeSeries = "";
      if (searchInput) searchInput.value = "";
      applyNotesFilter(true);
    });

    applyNotesFilter(false);
  }
})();
