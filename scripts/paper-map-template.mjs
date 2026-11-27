import { Lexer } from "marked";

function escapeHtml(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function publicUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function inlineText(value) {
  return escapeHtml(value).replace(/\r\n?|\n/g, "<br>");
}

function compactUrlLabel(value) {
  if (!/^https?:\/\//i.test(value.trim()) || !publicUrl(value)) return "";
  const url = new URL(value);
  const label = url.host + (url.pathname === "/" ? "" : url.pathname) + url.search + url.hash;
  return label.length > 44 ? `${label.slice(0, 41)}…` : label;
}

function renderInlineTokens(tokens) {
  return tokens.map((token) => {
    if (token.type === "strong" || token.type === "em") {
      const tag = token.type === "strong" ? "strong" : "em";
      return `<${tag}>${renderInlineTokens(token.tokens || [])}</${tag}>`;
    }
    if (token.type === "br") return "<br>";
    if (token.type === "link") {
      const href = publicUrl(token.href);
      const label = renderInlineTokens(token.tokens || []);
      if (!href) return label;
      const compactLabel = compactUrlLabel(token.text || "");
      const title = [...new Set([token.title, token.text, href].filter(Boolean))].join(" · ");
      return `<a class="map-inline-link" href="${escapeHtml(href)}" title="${escapeHtml(title)}" target="_blank" rel="noopener noreferrer">${compactLabel ? `${escapeHtml(compactLabel)}<span aria-hidden="true"> ↗</span>` : label}</a>`;
    }
    // Raw HTML is always text; images contribute only their alt text.
    return inlineText(token.type === "html" ? token.raw : token.text ?? token.raw ?? "");
  }).join("");
}

function inlineMarkdown(value) {
  return renderInlineTokens(Lexer.lexInline(String(value || "—")));
}

function noteText(value) {
  return inlineMarkdown(String(value || "—").replace(/(?:;|；)?[ \t]+(?=\d+\.)/g, "\n"));
}

function optionList(values, emptyLabel) {
  const entries = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  return `<option value="">${emptyLabel}</option>` + entries.map((value) =>
    `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
}

function renderPaper(paper) {
  const noteHref = publicUrl(paper.readingUrl);
  const external = publicUrl(paper.paperUrl);
  const titleId = `map-title-${encodeURIComponent(paper.slug)}`;
  const notesId = `map-notes-${encodeURIComponent(paper.slug)}`;
  const notes = [["优点", paper.pros], ["缺点", paper.cons], ["感想", paper.thoughts]]
    .filter(([, value]) => value && !["—", "-"].includes(String(value).trim()) && String(value).trim());
  return `
          <tbody class="map-entry" data-paper-id="${escapeHtml(paper.slug)}">
            <tr class="map-entry-row">
              <td class="map-title-cell" data-label="标题">
                <span class="map-paper-title" id="${titleId}">${external ? `<a href="${escapeHtml(external)}" target="_blank" rel="noopener noreferrer">${escapeHtml(paper.title)}<span class="map-external" aria-hidden="true"> ↗</span></a>` : escapeHtml(paper.title)}</span>
                ${noteHref || notes.length ? `<div class="map-title-actions">
                  ${noteHref ? `<a class="map-note-link" href="${escapeHtml(noteHref)}" target="_blank" rel="noopener noreferrer">阅读笔记 <span aria-hidden="true">↗</span></a>` : ""}
                  ${notes.length ? `<button class="map-expand" type="button" aria-expanded="true" aria-controls="${notesId}" aria-describedby="${titleId}" aria-label="收起阅读批注" hidden><span class="map-expand-symbol" aria-hidden="true">−</span> 批注</button>` : ""}
                </div>` : ""}
              </td>
              <td class="map-paper-year" data-label="时间">${escapeHtml(paper.year || "—")}</td>
              <td class="map-paper-venue" data-label="会议/刊">${escapeHtml(paper.venue || "—")}</td>
              <td data-label="主题"><div class="map-paper-topics">${(paper.topics || []).map((topic) => `<span class="map-topic">${escapeHtml(topic)}</span>`).join("") || "—"}</div></td>
              <td class="map-summary-cell" data-label="一句话描述"><div class="map-paper-summary">${inlineMarkdown(paper.summary)}</div></td>
            </tr>
            ${notes.length ? `<tr class="map-notes-row" id="${notesId}"><td colspan="5">
              <div class="map-entry-notes">${notes.map(([label, value]) => `<section><h3>${label}</h3><p>${noteText(value)}</p></section>`).join("")}</div>
            </td></tr>` : ""}
          </tbody>`;
}

function clientRecord(paper) {
  const { slug, title, year, venue, topics, stage, status, summary, pros, cons, thoughts, authors } = paper;
  return { slug, title, year, venue, topics, stage, status, summary, pros, cons, thoughts, authors };
}

export function renderMapPage({ papers, source = {} }) {
  const ordered = [...papers].sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || a.title.localeCompare(b.title, "en"));
  const payload = JSON.stringify(ordered.map(clientRecord)).replace(/</g, "\\u003c").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const sourceLink = source.kind === 'obsidian' ? '../notes/' : publicUrl(source.repository) || "https://github.com/kugaichen/paper-reading-map";
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#fdfcf9" />
    <meta name="description" content="网络、系统与硬件论文阅读地图，按主题、会议与阅读阶段浏览笔记。" />
    <title>Paper reading map — Kugai Chen</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&amp;family=Noto+Serif+SC:wght@400;600&amp;family=Source+Sans+3:wght@400;500;600&amp;family=Source+Serif+4:ital,wght@0,400;0,600;1,400&amp;display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="../styles.css" />
    <link rel="stylesheet" href="../paper-map.css" />
    <script src="../site-ui.js" defer></script>
    <script src="../paper-map.js" defer></script>
  </head>
  <body class="paper-map-page" id="top">
    <a class="skip-link" href="#main">跳到论文索引</a>
    <header class="site-header">
      <a class="brand" href="../">Kugai Chen</a>
      <nav class="home-nav" aria-label="主要导航">
        <a href="../notes/">Notes</a>
        <a href="./" aria-current="page">Map</a>
        <a href="../#series">Series</a>
        <button type="button" class="ui-control-btn" data-toggle-theme aria-pressed="false">暗色</button>
      </nav>
    </header>
    <main class="map-shell" id="main">
      <header class="map-hero">
        <p class="eyebrow">PAPERS, QUESTIONS &amp; CONNECTIONS</p>
        <h1>Paper reading map<span class="title-period">.</span></h1>
        <p class="map-intro">记录网络、系统与硬件论文中的问题、方法和阅读判断。</p>
      </header>

      <form id="paper-map-filters" class="map-filters" role="search" aria-label="筛选论文" hidden>
        <div class="map-field map-search">
          <div class="map-field-header"><label for="map-query">搜索笔记</label><button id="map-reset" class="map-text-button" type="button" hidden>清除筛选</button></div>
          <input id="map-query" name="q" type="search" placeholder="标题、作者、主题或笔记…" autocomplete="off" maxlength="200" />
        </div>
        <div class="map-field"><label for="map-venue">会议 / 期刊</label><select id="map-venue" name="venue">${optionList(papers.map((paper) => paper.venue), "全部会议")}</select></div>
        <div class="map-field"><label for="map-stage">阅读阶段</label><select id="map-stage" name="stage">${optionList(papers.map((paper) => paper.stage), "全部阶段")}</select></div>
        <div class="map-field"><label for="map-topic">主题</label><select id="map-topic" name="topic">${optionList(papers.flatMap((paper) => paper.topics || []), "全部主题")}</select></div>
        <div class="map-field"><label for="map-sort">排序</label><select id="map-sort" name="sort"><option value="year-desc">年份：从新到旧</option><option value="year-asc">年份：从旧到新</option><option value="title">论文标题</option></select></div>
      </form>

      <p id="map-count" class="sr-only" role="status" aria-live="polite" aria-atomic="true">${papers.length} 篇论文</p>
      <section class="map-index" aria-label="论文索引">
        <table id="map-entries" class="map-table">
          <caption class="sr-only">论文阅读地图</caption>
          <colgroup><col class="map-col-title"><col class="map-col-year"><col class="map-col-venue"><col class="map-col-topics"><col class="map-col-summary"></colgroup>
          <thead><tr><th scope="col">标题</th><th scope="col">时间</th><th scope="col">会议/刊</th><th scope="col">主题</th><th scope="col">一句话描述</th></tr></thead>${ordered.map(renderPaper).join("")}
        </table>
        <div id="map-empty" class="map-empty" hidden><p>没有匹配的论文。</p><button class="map-text-button" type="button" id="map-empty-reset">清除筛选</button></div>
      </section>
    </main>
    <footer>
      <p class="footer-meta">© 2026 Kugai Chen</p>
      <a class="map-source-link" href="${escapeHtml(sourceLink)}">${source.kind === 'obsidian' ? '全部笔记' : '源笔记 ↗'}</a>
      <a class="footer-top" href="#top">回到顶部 ↑</a>
    </footer>
    <script type="application/json" id="paper-map-data">${payload}</script>
  </body>
</html>
`.replace(/[\t ]+$/gm, "");
}
