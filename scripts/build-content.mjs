import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { marked } from "marked";
import { buildPaperMap } from "./build-paper-map.mjs";
import { renderImageViewer } from "./article-image-viewer.mjs";

const SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPT_DIRECTORY, "..");
const POSTS_DIRECTORY = path.join(ROOT, "content", "posts");
const DIST_DIRECTORY = path.join(ROOT, "dist");
const HOME_PATH = path.join(DIST_DIRECTORY, "index.html");
const SITE_URL = "https://kugaichen.github.io/blog";

const SERIES = [
  {
    name: "Paper Reading",
    labelZh: "论文精读",
    description: "Breaking research into questions, evidence, methods, and reproducible judgment.",
  },
  {
    name: "Chip Design",
    labelZh: "芯片与硬件设计",
    description: "Notes on architecture, interconnects, verification, and performance trade-offs.",
  },
  {
    name: "Inspiration",
    labelZh: "体系结构与随笔",
    description: "Unfinished ideas, useful analogies, failed attempts, and the next hypothesis.",
  },
];

const GOOGLE_FONTS_HTML = `    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&amp;family=Noto+Serif+SC:wght@400;600&amp;family=Source+Sans+3:wght@400;500;600&amp;family=Source+Serif+4:ital,wght@0,400;0,600;1,400&amp;display=swap" rel="stylesheet" />`;

marked.setOptions({ gfm: true, breaks: false });

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeXml(value = "") {
  return escapeHtml(value);
}

function parseFrontMatter(source, filePath) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) throw new Error(`Missing front matter: ${filePath}`);

  const metadata = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    metadata[key] = value;
  }

  const required = ["title", "date", "series", "slug", "description"];
  for (const key of required) {
    if (!metadata[key]) throw new Error(`Missing front matter field "${key}": ${filePath}`);
  }
  if (!SERIES.some((entry) => entry.name === metadata.series)) {
    throw new Error(`Unsupported series "${metadata.series}": ${filePath}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(metadata.date)) {
    throw new Error(`Date must use YYYY-MM-DD: ${filePath}`);
  }

  const related = metadata.related
    ? metadata.related.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  return {
    metadata: {
      author: "Kugai Chen",
      language: "en",
      ...metadata,
      related,
    },
    body: source
      .slice(match[0].length)
      .replace(/^(?:\r?\n)*# .*(?:\r?\n)+/, ""),
  };
}

function computeReadingStats(markdown) {
  const plain = markdown
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  const zhChars = (plain.match(/[\u4e00-\u9fff]/g) || []).length;
  const enWords = (plain.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9_]+/g) || []).length;
  const minutes = Math.max(1, Math.ceil(zhChars / 400 + enWords / 250));
  const totalUnits = zhChars + enWords;
  return { zhChars, enWords, totalUnits, minutes };
}

function plainHeading(value) {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/(^|[\s(（[【])_([^_]+)_(?=$|[\s)）\]】.,，。！？；：])/g, "$1$2")
    .trim();
}

function slugify(value, fallback) {
  const slug = plainHeading(value)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

function extractHeadings(markdown) {
  const headings = [];
  const counts = new Map();
  const stripped = markdown.replace(/```[\s\S]*?```/g, "");
  const pattern = /^(#{2,3})\s+(.+)$/gm;
  let match;

  while ((match = pattern.exec(stripped)) !== null) {
    const title = plainHeading(match[2]);
    const base = slugify(title, `section-${headings.length + 1}`);
    const count = (counts.get(base) || 0) + 1;
    counts.set(base, count);
    headings.push({
      level: match[1].length,
      title,
      id: count === 1 ? base : `${base}-${count}`,
    });
  }
  return headings;
}

function highlightCode(escapedCode, lang = "") {
  const normalized = lang.toLowerCase();
  if (!normalized || normalized === "text" || normalized === "plain") return escapedCode;

  const keywordsByLang = {
    verilog: /\b(module|endmodule|input|output|inout|wire|reg|logic|always|always_ff|always_comb|posedge|negedge|begin|end|if|else|case|endcase|assign|localparam|parameter|for|return|integer|signed|unsigned)\b/g,
    sv: /\b(module|endmodule|input|output|inout|wire|reg|logic|always|always_ff|always_comb|posedge|negedge|begin|end|if|else|case|endcase|assign|localparam|parameter|for|return|typedef|struct|packed|enum)\b/g,
    asm: /\b(lw|sw|ld|sd|add|addi|sub|mul|div|fmul\.d|fadd\.d|fsub\.d|beq|bne|jal|jalr|nop|mov|jmp|ret|call)\b/g,
    c: /\b(int|uint32_t|uint64_t|uint8_t|size_t|void|char|struct|const|static|inline|return|if|else|for|while|switch|case|break|continue|typedef|sizeof)\b/g,
    cpp: /\b(int|uint32_t|uint64_t|size_t|void|auto|class|struct|const|constexpr|static|inline|return|if|else|for|while|namespace|template|typename)\b/g,
    python: /\b(def|class|return|if|elif|else|for|while|in|import|from|as|with|try|except|None|True|False|and|or|not)\b/g,
    bash: /\b(if|then|else|fi|for|do|done|export|echo|cd|git|npm|node|python)\b/g,
    powershell: /\b(if|else|foreach|function|return|git|npm|node|python)\b/g,
  };

  const kwRegex = keywordsByLang[normalized] || keywordsByLang.c;
  const commentRegex =
    normalized === "asm" || normalized === "python" || normalized === "bash" || normalized === "powershell"
      ? /(#[^\n]*)/g
      : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g;

  const placeholders = [];
  const stash = (cls, text) => {
    const token = `\u0000TOK${placeholders.length}\u0000`;
    placeholders.push(`<span class="${cls}">${text}</span>`);
    return token;
  };

  let out = escapedCode
    .replace(commentRegex, (m) => stash("tok-com", m))
    .replace(/(&quot;[^&\n]*?&quot;|&#039;[^&\n]*?&#039;)/g, (m) => stash("tok-str", m))
    .replace(kwRegex, (m) => stash("tok-kw", m))
    .replace(/\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b/g, (m) => stash("tok-num", m));

  if (normalized === "asm") {
    out = out.replace(/\b([xf]\d+|sp|ra|zero)\b/g, (m) => stash("tok-type", m));
  }

  return out.replace(/\u0000TOK(\d+)\u0000/g, (_m, idx) => placeholders[Number(idx)]);
}

function hasExplicitFigureNumber(caption = "") {
  const plain = caption.replace(/<[^>]+>/g, "").trim();
  return /^(?:图\s*\d|Fig(?:ure)?\.?\s*\d|[A-Za-z0-9+_-]+\s+Fig\.?\s*\d)/i.test(plain);
}

function renderMarkdown(markdown, language = "zh-CN") {
  const headings = extractHeadings(markdown);
  let headingIndex = 0;
  let html = marked.parse(markdown);

  html = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (full, level, inner) => {
    const heading = headings[headingIndex++];
    if (!heading) return full;
    const id = escapeHtml(heading.id);
    return `<h${level} id="${id}"><a class="heading-anchor" href="#${id}" aria-label="Link to this section">#</a>${inner}</h${level}>`;
  });

  html = html.replace(
    /<p><img src="([^"]+)" alt="([^"]*)"(?: title="([^"]*)")?><\/p>/g,
    (_full, source, alt, title) => {
      const caption = title || alt;
      const cls = hasExplicitFigureNumber(caption) ? ' class="has-explicit-number"' : "";
      return (
        `<figure><a class="article-image-link" href="${source}" target="_blank" rel="noopener noreferrer" title="查看原图"><img src="${source}" alt="${alt}" loading="lazy"></a>` +
        `<figcaption${cls}>${caption}</figcaption></figure>`
      );
    },
  );

  // Wrap tables in a responsive horizontal scroll container
  html = html.replace(/<table(\b[^>]*)>([\s\S]*?)<\/table>/g, (full, attrs, inner) => {
    return `<div class="table-scroll"><table${attrs}>${inner}</table></div>`;
  });

  // Enhance fenced code blocks with language header, copy button & subtle syntax highlighting
  html = html.replace(
    /<pre><code(?: class="language-([^"]+)")?>([\s\S]*?)<\/code><\/pre>/g,
    (_full, lang = "", code) => {
      const label = lang ? escapeHtml(lang.toUpperCase()) : "CODE";
      const highlighted = highlightCode(code, lang);
      return `<div class="code-block"><div class="code-header"><span>${label}</span><button type="button" class="code-copy-btn">复制</button></div><pre><code${lang ? ` class="language-${escapeHtml(lang)}"` : ""}>${highlighted}</code></pre></div>`;
    },
  );

  html = html.replace(
    /<a href="(https?:\/\/[^"]+)">/g,
    '<a class="external-reference" href="$1" target="_blank" rel="noreferrer">',
  );

  const isChinese = language.startsWith("zh");
  const firstSectionOffset = html.search(/<h2\b/);
  html = html.replace(/<blockquote>\s*<p>/, (match, offset) => {
    if (firstSectionOffset !== -1 && offset > firstSectionOffset) return match;
    const label = isChinese ? "导读：" : "Abstract:";
    return `<blockquote class="article-abstract"><p><span class="annotation-label">${label}</span> `;
  });

  const usesPaperReading = /\bclass="[^"]*\batp-reading\b/.test(html);
  return { html, headings, usesPaperReading };
}

function formatDate(date, style = "long") {
  const value = new Date(`${date}T00:00:00Z`);
  const options =
    style === "short"
      ? { month: "short", year: "numeric", timeZone: "UTC" }
      : { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" };
  return new Intl.DateTimeFormat("en", options).format(value);
}

function renderToc(headings, language, maxDepth = 3) {
  const sections = [];
  let currentSection = null;

  for (const heading of headings) {
    if (heading.level === 2) {
      currentSection = { ...heading, children: [] };
      sections.push(currentSection);
    } else if (heading.level === 3 && maxDepth >= 3 && currentSection) {
      currentSection.children.push(heading);
    }
  }

  const items = sections
    .map((heading) => {
      const sectionTitle = heading.title.replace(/^\d+[.．、]\s*/u, "").split(/[:：]/u)[0].trim();
      const children = heading.children.length
        ? `<ul>${heading.children
            .map(
              (child) =>
                `<li><a href="#${escapeHtml(child.id)}">${escapeHtml(child.title)}</a></li>`,
            )
            .join("")}</ul>`
        : "";
      return `<li><a href="#${escapeHtml(heading.id)}" data-section-title="${escapeHtml(sectionTitle)}">${escapeHtml(heading.title)}</a>${children}</li>`;
    })
    .join("\n");

  if (!sections.length) return "";
  const isChinese = language.startsWith("zh");
  return `
        <nav class="article-toc" aria-label="Table of contents">
          <details class="toc-disclosure" open>
            <summary class="toc-heading"><span>${isChinese ? "目录" : "Contents"}</span><span class="toc-count">${sections.length} ${isChinese ? "个章节" : "sections"}</span><span class="toc-current"><span class="toc-current-title"></span><span class="toc-current-position"></span></span></summary>
            <ul>${items}</ul>
          </details>
        </nav>`;
}

function selectRelatedPosts(post, allPosts) {
  const bySlug = new Map(allPosts.map((p) => [p.metadata.slug, p]));
  const picked = [];
  for (const slug of post.metadata.related || []) {
    const target = bySlug.get(slug);
    if (target && target.metadata.slug !== post.metadata.slug) picked.push(target);
  }
  for (const candidate of allPosts) {
    if (picked.length >= 2) break;
    if (candidate.metadata.slug === post.metadata.slug) continue;
    if (picked.some((p) => p.metadata.slug === candidate.metadata.slug)) continue;
    if (candidate.metadata.series === post.metadata.series) picked.push(candidate);
  }
  for (const candidate of allPosts) {
    if (picked.length >= 2) break;
    if (candidate.metadata.slug === post.metadata.slug) continue;
    if (picked.some((p) => p.metadata.slug === candidate.metadata.slug)) continue;
    picked.push(candidate);
  }
  return picked.slice(0, 2);
}

function renderRelatedSection(relatedPosts) {
  if (!relatedPosts.length) return "";
  const cards = relatedPosts
    .map(
      (item) => `          <a class="related-card" href="../${escapeHtml(item.metadata.slug)}/">
            <span class="related-card-meta">${escapeHtml(item.metadata.series)} · 约 ${item.stats.minutes} 分钟</span>
            <span class="related-card-title">${escapeHtml(item.metadata.title)}</span>
            <span class="related-card-desc">${escapeHtml(item.metadata.description)}</span>
          </a>`,
    )
    .join("\n");
  return `
      <section class="article-related" aria-label="延伸阅读">
        <h2>延伸阅读 · Related Notes</h2>
        <div class="related-grid">
${cards}
        </div>
      </section>`;
}

function renderArticle(post, index, allPosts) {
  const { metadata, stats } = post;
  const { html, headings, usesPaperReading } = renderMarkdown(post.body, metadata.language);
  const title = escapeHtml(metadata.title);
  const description = escapeHtml(metadata.description);
  const author = escapeHtml(metadata.author);
  const series = escapeHtml(metadata.series);
  const seriesQuery = encodeURIComponent(metadata.series);
  const language = escapeHtml(metadata.language);
  const canonicalUrl = `${SITE_URL}/blog/${encodeURIComponent(metadata.slug)}/`;
  const newerPost = index > 0 ? allPosts[index - 1] : null;
  const olderPost = index < allPosts.length - 1 ? allPosts[index + 1] : null;
  const relatedPosts = selectRelatedPosts(post, allPosts);

  const paperReadingHead = usesPaperReading
    ? `\n    <link rel="stylesheet" href="../../paper-reading.css" />\n    <script src="../../paper-reading.js" defer></script>`
    : "";

  const prevHtml = newerPost
    ? `<a class="article-end-prev" href="../${escapeHtml(newerPost.metadata.slug)}/"><span class="article-end-label">← 较新一篇</span><span class="article-end-title">${escapeHtml(newerPost.metadata.title)}</span></a>`
    : `<span class="article-end-prev"></span>`;
  const nextHtml = olderPost
    ? `<a class="article-end-next" href="../${escapeHtml(olderPost.metadata.slug)}/"><span class="article-end-label">较早一篇 →</span><span class="article-end-title">${escapeHtml(olderPost.metadata.title)}</span></a>`
    : `<span class="article-end-next"></span>`;

  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#fdfcf9" />
    <meta name="description" content="${description}" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="${title} — ${author}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta name="twitter:card" content="summary" />
    <link rel="alternate" type="application/rss+xml" title="Research Notes — Kugai Chen" href="../../rss.xml" />
    <title>${title} — ${author}</title>
${GOOGLE_FONTS_HTML}
    <link rel="stylesheet" href="../../styles.css" />
    <link rel="stylesheet" href="../../article.css" />${paperReadingHead}
    <script src="../../site-ui.js" defer></script>
  </head>
  <body>
    <a class="skip-link" href="#article">Skip to article</a>
    <header class="site-header article-site-header">
      <a class="brand" href="../../">Kugai Chen</a>
      <nav class="article-nav" aria-label="Primary navigation">
        <a href="../../notes/">Notes</a>
        <a href="../../papers/">Map</a>
        <a href="../../#series">Series</a>
        <span class="article-header-controls">
          <button type="button" class="ui-control-btn" data-toggle-font aria-pressed="false">无衬线</button>
          <button type="button" class="ui-control-btn" data-toggle-theme aria-pressed="false">暗色</button>
        </span>
      </nav>
    </header>
    <div class="reading-progress" aria-hidden="true"><div class="reading-progress-bar"></div></div>

    <main class="article-page" id="article">
      <header class="article-hero">
        <p class="article-series"><a href="../../notes/?series=${seriesQuery}">${series}</a></p>
        <h1>${title}</h1>
        <p class="article-byline">
          <span>${author}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <time datetime="${metadata.date}">${formatDate(metadata.date)}</time>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span class="meta-stat">约 ${stats.minutes} 分钟阅读</span>
        </p>
      </header>
      <div class="post-content-shell">
${renderToc(headings, language, Number(metadata.tocDepth) || 3)}
        <article class="article-body">
${html}
        </article>
      </div>
${renderRelatedSection(relatedPosts)}
      <nav class="article-end" aria-label="Article navigation">
        ${prevHtml}
        <div class="article-end-center">
          <a href="../../notes/">全部笔记</a>
          <a href="#article">顶部 ↑</a>
        </div>
        ${nextHtml}
      </nav>
    </main>

    <script>
      (() => {
        const toc = document.querySelector(".article-toc");
        const article = document.querySelector(".article-body");
        if (!toc || !article) return;

        const disclosure = toc.querySelector("details");
        const summary = disclosure.querySelector("summary");
        const currentTitle = summary.querySelector(".toc-current-title");
        const currentPosition = summary.querySelector(".toc-current-position");
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        let compact = null;

        const headings = [...article.querySelectorAll("h2[id], h3[id]")];
        const links = new Map(
          [...toc.querySelectorAll("a[href^='#']")].map((link) => [decodeURIComponent(link.hash.slice(1)), link]),
        );
        const sectionLinks = [...toc.querySelectorAll("a[data-section-title]")];
        const parentSections = new Map();
        let sectionLink = null;
        for (const heading of headings) {
          if (heading.tagName === "H2") sectionLink = links.get(heading.id);
          parentSections.set(heading.id, sectionLink);
        }
        let previousLink = null;
        let previousSection = null;

        function updateCurrentSection() {
          if (compact && disclosure.open) return;
          const threshold = compact
            ? summary.getBoundingClientRect().bottom + 24
            : parseFloat(getComputedStyle(toc).top) + 24;
          let current = headings[0];

          const nearBottom =
            window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8;
          if (nearBottom && headings.length) {
            current = headings[headings.length - 1];
          } else {
            for (const heading of headings) {
              if (heading.getBoundingClientRect().top <= threshold) current = heading;
              else break;
            }
          }

          const currentLink = links.get(current?.id);
          const currentSection = parentSections.get(current?.id);
          if (currentSection && currentSection !== previousSection) {
            previousSection = currentSection;
            currentTitle.textContent = currentSection.dataset.sectionTitle;
            currentTitle.title = currentSection.textContent;
            currentPosition.textContent = "· " + (sectionLinks.indexOf(currentSection) + 1) + "/" + sectionLinks.length;
          }
          const orderedLinks = [...links.values()];
          const currentIndex = currentLink ? orderedLinks.indexOf(currentLink) : -1;
          orderedLinks.forEach((link, idx) => {
            const active = link === currentLink;
            const isParent = Boolean(currentSection && link === currentSection && !active);
            const isPast = currentIndex !== -1 && idx < currentIndex && !isParent;
            const isUpcoming = currentIndex !== -1 && idx > currentIndex;
            link.classList.toggle("is-current", active);
            link.classList.toggle("is-current-parent", isParent);
            link.classList.toggle("is-past", isPast);
            link.classList.toggle("is-upcoming", isUpcoming);
            if (active) link.setAttribute("aria-current", "location");
            else link.removeAttribute("aria-current");
          });

          if (currentLink && currentLink !== previousLink) {
            previousLink = currentLink;
            if (!compact && toc.scrollHeight > toc.clientHeight) {
              const targetTop = currentLink.offsetTop - (toc.clientHeight - currentLink.offsetHeight) / 2;
              const maxTop = toc.scrollHeight - toc.clientHeight;
              toc.scrollTo({
                top: Math.max(0, Math.min(targetTop, maxTop)),
                behavior: reducedMotion.matches ? "auto" : "smooth",
              });
            }
          }
        }

        let frame = null;
        function scheduleUpdate() {
          if (frame !== null) return;
          frame = requestAnimationFrame(() => {
            frame = null;
            updateCurrentSection();
          });
        }

        function syncTocLayout() {
          toc.classList.remove("is-collapsible");
          const nextCompact = getComputedStyle(toc).position === "static";
          toc.classList.toggle("is-collapsible", nextCompact);
          if (compact !== nextCompact) disclosure.open = !nextCompact;
          compact = nextCompact;
          summary.tabIndex = compact ? 0 : -1;
          scheduleUpdate();
        }

        summary.addEventListener("click", (event) => {
          if (!compact) event.preventDefault();
        });
        toc.addEventListener("click", (event) => {
          if (compact && event.target.closest("a[href^='#']")) disclosure.open = false;
        });
        disclosure.addEventListener("toggle", scheduleUpdate);
        window.addEventListener("hashchange", scheduleUpdate);
        window.addEventListener("load", scheduleUpdate);
        window.addEventListener("scroll", scheduleUpdate, { passive: true });
        window.addEventListener("resize", syncTocLayout);
        syncTocLayout();
      })();
    </script>

    ${renderImageViewer()}
    <footer>
      <p class="footer-meta">© 2026 Kugai Chen</p>
      <p class="footer-series">Paper Reading / Chip Design / Inspiration</p>
      <a class="footer-top" href="#article">回到顶部 ↑</a>
    </footer>
  </body>
</html>
`;
}

function renderSeries(posts) {
  return SERIES.map((series, index) => {
    const matchingPosts = posts.filter((post) => post.metadata.series === series.name);
    const seriesHref = `./notes/?series=${encodeURIComponent(series.name)}`;
    const heading = `<a href="${seriesHref}">${escapeHtml(series.name)}</a>`;
    const count = matchingPosts.length
      ? `<span class="series-count">${matchingPosts.length} ${matchingPosts.length === 1 ? "essay" : "essays"}</span>`
      : "";

    return `          <article class="series-item">
            <p class="series-index">${String(index + 1).padStart(2, "0")}</p>
            <h3>${heading}</h3>
            <p>${escapeHtml(series.description)}${count}</p>
          </article>`;
  }).join("\n\n");
}

function renderConnectionism(posts, limit = 3) {
  return posts
    .slice(0, limit)
    .map(
      (post) => `          <article class="post-item" data-series="${escapeHtml(post.metadata.series)}">
            <div class="post-meta">
              <time datetime="${post.metadata.date}">${formatDate(post.metadata.date, "short")}</time>
              <span class="post-series">${escapeHtml(post.metadata.series)}</span>
              <span class="post-read-time">${post.stats.minutes} min</span>
            </div>
            <div class="post-info">
              <h3><a href="./blog/${escapeHtml(post.metadata.slug)}/">${escapeHtml(post.metadata.title)}</a></h3>
              <p>${escapeHtml(post.metadata.description)}</p>
            </div>
          </article>`,
    )
    .join("\n\n");
}

function replaceGeneratedBlock(source, name, content) {
  const start = `<!-- content:${name}:start -->`;
  const end = `<!-- content:${name}:end -->`;
  const pattern = new RegExp(`${start}[\\s\\S]*?${end}`);
  if (!pattern.test(source)) throw new Error(`Missing generated markers for ${name}`);
  return source.replace(pattern, `${start}\n${content}\n        ${end}`);
}

async function writeText(filePath, content, check) {
  if (check) {
    const current = await fs.readFile(filePath, "utf8").catch(() => null);
    if (current !== content) throw new Error(`Generated file is stale: ${path.relative(ROOT, filePath)}`);
    return;
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, "utf8");
}

function renderNotes(posts) {
  const list = renderConnectionism(posts, posts.length).replaceAll('href="./blog/', 'href="../blog/');
  const seriesTabs = [
    `<button type="button" class="notes-tab is-active" data-series-filter="" aria-pressed="true">全部 (${posts.length})</button>`,
    ...SERIES.map((series) => {
      const n = posts.filter((p) => p.metadata.series === series.name).length;
      return `<button type="button" class="notes-tab" data-series-filter="${escapeHtml(series.name)}" aria-pressed="false">${escapeHtml(series.name)} (${n})</button>`;
    }),
  ].join("\n          ");

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#fdfcf9" />
    <title>Notes — Kugai Chen</title>
    <meta name="description" content="论文精读、芯片与网络硬件设计、体系结构学习笔记全集。" />
    <link rel="alternate" type="application/rss+xml" title="Research Notes — Kugai Chen" href="../rss.xml" />
${GOOGLE_FONTS_HTML}
    <link rel="stylesheet" href="../styles.css" />
    <link rel="stylesheet" href="../article.css" />
    <script src="../site-ui.js" defer></script>
  </head>
  <body>
    <a class="skip-link" href="#notes">Skip to notes</a>
    <header class="site-header article-site-header">
      <a class="brand" href="../">Kugai Chen</a>
      <nav class="article-nav" aria-label="Primary navigation">
        <a href="./" aria-current="page">Notes</a>
        <a href="../papers/">Map</a>
        <a href="../#series">Series</a>
        <span class="article-header-controls">
          <button type="button" class="ui-control-btn" data-toggle-theme aria-pressed="false">暗色</button>
        </span>
      </nav>
    </header>
    <main class="article-page notes-page" id="notes">
      <header class="notes-hero">
        <p class="eyebrow">ARCHIVE · ${posts.length} NOTES</p>
        <h1>Notes<span class="title-period">.</span></h1>
        <p class="notes-hero-desc">按时间收录全部论文精读、网络与芯片硬件设计整理及体系结构图解。可按专栏或关键词快速筛选。</p>
      </header>
      <section class="notes-toolbar" id="notes-filter" aria-label="筛选文章">
        <div class="notes-tabs" role="group" aria-label="按专栏筛选">
          ${seriesTabs}
        </div>
        <div class="notes-search-wrap">
          <input id="notes-search" type="search" placeholder="搜索标题、关键词或主题…" autocomplete="off" aria-label="搜索文章" />
          <span class="notes-count" id="notes-count">共 ${posts.length} 篇</span>
        </div>
      </section>
      <div class="post-list">
${list}
      </div>
      <div class="notes-empty" id="notes-empty" hidden>
        <p>没有找到匹配的笔记。</p>
        <button type="button" class="ui-control-btn" id="notes-reset">显示全部</button>
      </div>
    </main>
    <footer>
      <p class="footer-meta">© 2026 Kugai Chen</p>
      <p class="footer-series">Paper Reading / Chip Design / Inspiration</p>
      <a class="footer-top" href="#notes">回到顶部 ↑</a>
    </footer>
  </body>
</html>
`;
}

function renderRss(posts) {
  const items = posts
    .map((post) => {
      const link = `${SITE_URL}/blog/${encodeURIComponent(post.metadata.slug)}/`;
      const pubDate = new Date(`${post.metadata.date}T00:00:00Z`).toUTCString();
      return `    <item>
      <title>${escapeXml(post.metadata.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid>${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <category>${escapeXml(post.metadata.series)}</category>
      <description>${escapeXml(post.metadata.description)}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Research Notes — Kugai Chen</title>
    <link>${SITE_URL}/</link>
    <description>聚焦 AI 基础设施、在网计算、高速网络系统与芯片体系结构的论文精读与硬件图解。</description>
    <language>zh-CN</language>
${items}
  </channel>
</rss>
`;
}

export function localAssetReferences(markdown) {
  const references = [];
  const pattern = /!\[[^\]]*\]\(([^)]+)\)/g;
  let match;
  while ((match = pattern.exec(markdown)) !== null) {
    const candidate = match[1].trim().replace(/^<|>$/g, "").split(/\s+["']/)[0];
    if (!/^(?:https?:|data:|\/)/i.test(candidate)) references.push(candidate);
  }
  for (const tag of markdown.matchAll(/<(?:img|video|source)\b[^>]*>/gi)) {
    for (const attribute of tag[0].matchAll(/\b(?:src|poster)\s*=\s*["']([^"']+)["']/gi)) {
      const candidate = attribute[1];
      if (!/^(?:https?:|data:|\/)/i.test(candidate)) references.push(candidate);
    }
  }
  return [...new Set(references)];
}

async function syncAssets(post, outputDirectory, check) {
  for (const reference of localAssetReferences(post.body)) {
    const source = path.resolve(post.directory, reference);
    const destination = path.resolve(outputDirectory, reference);
    if (!source.startsWith(`${post.directory}${path.sep}`)) {
      throw new Error(`Image escapes post directory: ${reference}`);
    }
    if (!destination.startsWith(`${outputDirectory}${path.sep}`)) {
      throw new Error(`Image escapes output directory: ${reference}`);
    }

    const sourceStat = await fs.stat(source).catch(() => null);
    if (!sourceStat?.isFile()) throw new Error(`Missing image: ${source}`);

    if (check) {
      const destinationStat = await fs.stat(destination).catch(() => null);
      if (!destinationStat?.isFile() || destinationStat.size !== sourceStat.size) {
        throw new Error(`Generated image is stale: ${path.relative(ROOT, destination)}`);
      }
      continue;
    }

    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(source, destination);
  }
}

async function loadPosts() {
  const entries = await fs.readdir(POSTS_DIRECTORY, { withFileTypes: true });
  const posts = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(POSTS_DIRECTORY, entry.name);
    const filePath = path.join(directory, "index.md");
    const source = await fs.readFile(filePath, "utf8").catch(() => null);
    if (source === null) continue;
    const parsed = parseFrontMatter(source, filePath);
    const stats = computeReadingStats(parsed.body);
    posts.push({ ...parsed, stats, directory, filePath });
  }

  posts.sort((a, b) => b.metadata.date.localeCompare(a.metadata.date));
  const slugs = new Set();
  for (const post of posts) {
    if (slugs.has(post.metadata.slug)) throw new Error(`Duplicate slug: ${post.metadata.slug}`);
    slugs.add(post.metadata.slug);
  }
  return posts;
}

export async function buildSite({ check = false } = {}) {
  const posts = await loadPosts();
  if (!posts.length) throw new Error("No posts found in content/posts");

  for (let i = 0; i < posts.length; i += 1) {
    const post = posts[i];
    const outputDirectory = path.join(DIST_DIRECTORY, "blog", post.metadata.slug);
    await writeText(path.join(outputDirectory, "index.html"), renderArticle(post, i, posts), check);
    await syncAssets(post, outputDirectory, check);
  }

  let home = await fs.readFile(HOME_PATH, "utf8");
  home = replaceGeneratedBlock(home, "series", renderSeries(posts));
  home = replaceGeneratedBlock(home, "connectionism", renderConnectionism(posts));
  await writeText(HOME_PATH, home, check);
  await writeText(path.join(DIST_DIRECTORY, "notes", "index.html"), renderNotes(posts), check);
  await writeText(path.join(DIST_DIRECTORY, "rss.xml"), renderRss(posts), check);

  await buildPaperMap({ check });

  console.log(`${check ? "Checked" : "Built"} ${posts.length} post${posts.length === 1 ? "" : "s"}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildSite({ check: process.argv.includes("--check") }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
