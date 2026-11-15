---
title: 读一读 Insights into DeepSeek-V3
date: 2025-08-22
series: Paper Reading
slug: deepseek-v3-isca25
description: 从互联带宽、量化与通信压缩，到节点限制路由和访存语义，记录对 DeepSeek-V3 硬件设计启示的理解。
author: Kugai Chen
language: zh-CN
---
<style>
/*
 * ATP-specific figures and annotations only.
 * Typography and page grid follow the site's dist/article.css.
 * The original article text and image references are unchanged.
 */
/* Center the complete figures-and-notes column, with room for a separate TOC. */
.article-page:has(.atp-reading) {
  --article-width: clamp(960px, 76vw, 1120px);
  --article-toc-width: 200px;
  --article-toc-gap: 48px;
}
.article-page:has(.atp-reading) .post-content-shell {
  grid-template-columns: minmax(0, 1fr) minmax(0, var(--article-width)) minmax(0, 1fr);
  width: calc(100% - 2.6rem);
}

/* Base reading container: inherits exact blog typography */
.atp-reading {
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}
.atp-reading p {
  margin: 0 0 var(--article-paragraph-gap);
  color: inherit;
  font-size: inherit;
  line-height: inherit;
}
.atp-reading strong {
  font-weight: 600;
  color: var(--ink, #282828);
}
.atp-reading u {
  text-decoration-thickness: 1px;
  text-underline-offset: 4px;
  text-decoration-color: rgba(40, 40, 40, 0.45);
}

/* Opening Lede & Paper Metadata Card */
.atp-reading .atp-meta-card {
  margin: 0 0 2rem;
  padding: 0;
  background: transparent;
  border: 0;
  border-radius: 0;
}
.atp-reading .atp-lede {
  margin: 0 0 1rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--hair, rgba(0, 0, 0, 0.08));
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}
.atp-reading .atp-biblio {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1.2rem;
  margin: 0 0 0.9rem;
  font-family: var(--article-sans);
  font-size: 0.88rem;
  line-height: 1.6;
  color: var(--ink-soft, #504945);
}
.atp-reading .atp-biblio em {
  font-family: var(--article-serif);
  font-size: 1rem;
  font-weight: 600;
  font-style: italic;
  color: var(--ink, #282828);
}
.atp-reading .atp-biblio-links {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.atp-reading .atp-biblio-links a {
  display: inline-block;
  padding: 0.18rem 0.6rem;
  background: #fff;
  border: 1px solid var(--hair-strong, rgba(0, 0, 0, 0.16));
  border-radius: 4px;
  font-family: var(--article-sans);
  font-size: 12px;
  font-weight: 500;
  color: var(--ink, #282828);
  text-decoration: none;
  transition: background 150ms ease, border-color 150ms ease;
}
.atp-reading .atp-biblio-links a:hover {
  background: var(--article-code-inline-bg, #f3f3f0);
  border-color: var(--ink, #282828);
}

/* Researcher Spec Grid (Quick Architecture & Testbed Parameters) */
.atp-reading .atp-spec-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 0.8rem;
  font-family: var(--article-sans);
}
.atp-reading .atp-spec-item {
  padding: 0.65rem 0.8rem;
  background: #fff;
  border: 1px solid var(--hair, rgba(0, 0, 0, 0.08));
  border-radius: 6px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-soft, #504945);
}
.atp-reading .atp-spec-item strong {
  display: block;
  margin-bottom: 0.2rem;
  font-size: 11.5px;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--muted, #676767);
}

/* Toolbar for Layout Switching (Side-by-Side vs Stacked Wide View) */
.atp-reading .atp-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin: 1.2rem 0 1.8rem;
  padding: 0.55rem 0;
  background: transparent;
  border: 0;
  border-top: 1px solid var(--hair);
  border-bottom: 1px solid var(--hair);
  border-radius: 0;
  font-family: var(--article-sans);
  font-size: 12.5px;
  color: var(--muted, #676767);
}
.atp-reading .atp-view-btns {
  display: inline-flex;
  gap: 0.35rem;
}
.atp-reading .atp-view-btn {
  padding: 0.22rem 0.65rem;
  background: #fff;
  border: 1px solid var(--hair-strong, rgba(0, 0, 0, 0.16));
  border-radius: 4px;
  font-family: var(--article-sans);
  font-size: 12px;
  color: var(--ink-soft, #504945);
  cursor: pointer;
}
.atp-reading .atp-view-btn.active {
  background: var(--ink, #282828);
  border-color: var(--ink, #282828);
  color: #fff;
  font-weight: 500;
}

/* Two-Column Spread: Left Paper Figures + Right Arrow-Chain Notes */
.atp-reading .atp-spread {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  gap: 2rem;
  /* Both columns stay inside the centered article body. */
  width: 100%;
  max-width: none;
  margin: 1.6rem 0 2.8rem;
  align-items: start;
}
.atp-reading.atp-wide-mode .atp-spread {
  grid-template-columns: minmax(0, 1fr);
  gap: 1.4rem;
  max-width: none;
}
.atp-reading.atp-wide-mode .atp-notes {
  position: static;
  max-height: none;
  overflow-y: visible;
}

.atp-reading .atp-source {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}
.atp-reading .atp-source-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
  align-items: start;
}
.atp-reading .atp-source-card {
  background: transparent;
  border: 0;
  border-radius: 0;
  padding: 0;
}
.atp-reading .atp-source-card figure {
  margin: 0 auto;
}
.atp-reading .atp-source-card figure + figure {
  margin-top: 1.5rem;
}
.atp-reading figcaption::before {
  content: none;
}
.atp-reading .atp-pdf-tag {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.5rem 0.85rem;
  margin: 0 0 0.85rem;
  padding: 0 0 0.65rem;
  background: transparent;
  border-bottom: 1px solid var(--hair);
  border-radius: 0;
  font-family: var(--article-sans);
  font-size: var(--article-source-size);
  font-weight: 500;
  color: var(--ink-soft, #504945);
  line-height: 1.65;
}
.atp-reading .atp-pdf-tag a {
  font-family: var(--article-mono);
  font-size: var(--article-source-size);
  color: var(--ink-soft);
  text-decoration: none;
  white-space: nowrap;
}
.atp-reading .atp-source-pair .atp-pdf-tag {
  grid-template-columns: minmax(0, 1fr);
  gap: 0.3rem;
}
.atp-reading .atp-pdf-tag a:hover,
.atp-reading .atp-pdf-tag a:focus-visible {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.atp-reading .atp-source-card p {
  margin: 0;
}
.atp-reading .atp-source-card p + p {
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px dashed var(--hair, rgba(0, 0, 0, 0.08));
}
.atp-reading .atp-source img {
  display: block;
  width: 100%;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  background: #fff;
  border-radius: 3px;
  cursor: zoom-in;
}

/* Right-hand Arrow-Chain Annotations: Clean Editorial Typography */
.atp-reading .atp-notes {
  min-width: 0;
  position: sticky;
  top: var(--article-toc-top);
  max-height: calc(100dvh - var(--article-toc-top) - 1.5rem);
  overflow-y: auto;
  scrollbar-width: thin;
  padding-left: 1.25rem;
  padding-right: 0.35rem;
  border-left: 1px solid var(--hair);
}
.atp-reading .atp-notes :is(p, li) {
  text-align: left;
}
.atp-reading .atp-note-label,
.atp-reading .atp-notes p.atp-note-label {
  margin: 0 0 1.1rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--hair);
  font-family: var(--article-sans);
  font-size: var(--article-label-size);
  font-weight: 600;
  letter-spacing: 0;
  color: var(--ink);
  line-height: 1.65;
}
.atp-reading .atp-note-label::before {
  content: "READING NOTES";
  display: block;
  margin-bottom: 0.3rem;
  color: var(--accent);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.1em;
}
.atp-reading .atp-chain {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.atp-reading .atp-step {
  padding: 0.3rem 0;
  background: transparent;
  border: 0;
  border-radius: 0;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
}
.atp-reading .atp-step p {
  margin: 0;
  font-size: inherit;
  line-height: inherit;
}
.atp-reading .atp-step p + p {
  margin-top: 0.5rem;
}
.atp-reading .atp-step ul {
  margin: 0.4rem 0 0;
  padding-left: 1.2rem;
}
.atp-reading .atp-step li {
  margin-bottom: 0.25rem;
  line-height: 1.68;
}
.atp-reading .atp-step-Reflect {
  background: transparent;
  padding-left: 0.85rem;
  border-left: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
}
.atp-reading .atp-tag {
  display: block;
  margin: 0 0 0.3rem;
  padding: 0;
  background: transparent;
  border-radius: 0;
  font-family: var(--article-sans);
  font-size: var(--article-source-size);
  font-weight: 500;
  line-height: 1.65;
  color: var(--muted);
  vertical-align: baseline;
}
.atp-reading .atp-step-Reflect .atp-tag {
  background: transparent;
  color: var(--accent);
}
.atp-reading .atp-arrow {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding-left: 0;
  height: 1.4rem;
  margin: 0.2rem 0;
  font-family: var(--article-sans);
  font-size: 1rem;
  font-weight: 400;
  color: rgba(140, 140, 140, 0.65);
  user-select: none;
  line-height: 1;
}
.atp-reading .atp-notes .atp-caution {
  margin: 0.85rem 0 0;
  padding: 0.5rem 0 0.5rem 0.85rem;
  background: transparent;
  border: 0;
  border-left: 1px solid var(--hair);
  border-radius: 0;
  font-family: var(--article-sans);
  font-size: 0.84rem;
  line-height: 1.65;
  color: var(--ink-soft, #504945);
}

/* Preserve the bilingual body style without flattening the metadata hierarchy. */
.atp-reading .atp-notes,
.atp-reading .atp-notes :is(strong, em, i, code, u),
.atp-reading .atp-notes .atp-caution {
  font-family: var(--article-serif);
  font-size: inherit;
  font-weight: 400;
  font-style: normal;
  line-height: inherit;
  letter-spacing: inherit;
  text-transform: none;
  color: inherit;
}
.atp-reading .atp-notes strong {
  font-weight: 600;
}
.atp-reading .atp-notes code {
  padding: 0;
  background: transparent;
  border: 0;
  border-radius: 0;
}
.atp-reading .atp-notes :is(em, i, u) {
  text-decoration-line: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 4px;
  text-decoration-color: currentColor;
}

/* Full-width quick index; preserve readable columns on small screens. */
.atp-reading .atp-quick-index {
  width: 100%;
  overflow-x: auto;
}
.atp-reading .atp-quick-index table {
  width: 100%;
  min-width: 760px;
  max-width: none;
  table-layout: fixed;
}
.atp-reading .atp-quick-index :is(th, td):nth-child(1) {
  width: 23%;
}
.atp-reading .atp-quick-index :is(th, td):nth-child(2) {
  width: 22%;
}
.atp-reading .atp-quick-index :is(th, td):nth-child(3) {
  width: 55%;
}

/* Avoid clipping the left TOC on narrower desktop viewports. */
@media (max-width: 1700px) {
  .article-page:has(.atp-reading) .post-content-shell {
    display: block;
    width: min(var(--article-width), calc(100% - 2.6rem));
  }
  .article-page:has(.atp-reading) .article-toc {
    position: static;
    width: 100%;
    max-height: none;
    margin: 0 0 4rem;
    padding: 0;
    overflow: visible;
  }
  .atp-reading .atp-spread {
    width: 100%;
  }
  .atp-reading .atp-spec-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

/* Leave room for the compact TOC above a sticky commentary column. */
@media (min-width: 1101px) and (max-width: 1700px) {
  .atp-reading:not(.atp-wide-mode) .atp-notes {
    top: calc(var(--article-header-height) + 5rem);
    max-height: calc(100dvh - var(--article-header-height) - 6.5rem);
  }
}

@media (max-width: 1100px) {
  .article-page:has(.atp-reading) {
    --article-width: 730px;
  }
  .atp-reading .atp-spread {
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
  }
  .atp-reading .atp-source-pair {
    grid-template-columns: minmax(0, 1fr);
  }
  .atp-reading .atp-notes {
    position: static;
    max-height: none;
    overflow-y: visible;
    padding-left: 0.9rem;
  }
  .atp-reading .atp-view-btns {
    display: none;
  }
}

@media (max-width: 780px) {
  .atp-reading .atp-pdf-tag {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.3rem;
  }
  .atp-reading .atp-spec-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .atp-reading .atp-toolbar {
    display: none;
  }
}
@media print {
  .article-page:has(.atp-reading) .article-toc,
  .atp-reading .atp-toolbar {
    display: none;
  }
  .article-page:has(.atp-reading) .post-content-shell {
    display: block;
    width: 100%;
  }
  .atp-reading .atp-spread {
    display: block;
  }
  .atp-reading .atp-notes {
    position: static;
    max-height: none;
    overflow-y: visible;
  }
}

/* Compact presentation for the INAlloc reading notes. */
.atp-reading .atp-lede {
  margin-bottom: 1.25rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--hair);
}
.atp-reading .atp-meta-card {
  margin-bottom: 1.25rem;
}
.atp-reading .atp-biblio {
  justify-content: flex-start;
  align-items: baseline;
  gap: 0.45rem 1rem;
}
.atp-reading .atp-biblio .atp-paper-title {
  flex-basis: 100%;
  margin-bottom: 0.2rem;
  font-size: 1.125rem;
  line-height: 1.55;
  text-wrap: pretty;
}
.atp-reading .atp-paper-venue {
  white-space: nowrap;
}
.atp-reading .atp-biblio-links a {
  padding: 0;
  border: 0;
  background: transparent;
}
.atp-reading .atp-toolbar {
  justify-content: flex-end;
  margin: 0 0 1rem;
  padding: 0;
  border: 0;
}
.atp-reading .atp-source-card + .atp-source-card {
  padding-top: 1.5rem;
  border-top: 1px solid var(--hair);
}
.atp-reading .atp-spread + .atp-spread {
  padding-top: 1.5rem;
  border-top: 1px solid var(--hair);
}
.atp-reading .atp-notes {
  padding-left: 1.25rem;
  border-left: 1px solid var(--hair);
}
.atp-reading .atp-chain {
  gap: 1.1rem;
}
.atp-reading .atp-step {
  padding: 0;
  border-left: 0;
}
.atp-reading .atp-source-card figcaption {
  margin-top: 0.5rem;
  padding-top: 0;
  border-top: 0;
}
.atp-reading.atp-wide-mode .atp-notes {
  padding-top: 1.25rem;
  padding-left: 0;
  border-top: 1px solid var(--hair);
  border-left: 0;
}
@media (max-width: 1100px), print {
  .atp-reading .atp-notes {
    padding-top: 1.25rem;
    padding-left: 0;
    border-top: 1px solid var(--hair);
    border-left: 0;
  }
}
@media (max-width: 640px) {
  .atp-reading .atp-biblio .atp-paper-title {
    font-size: 1rem;
  }
}

/* INAlloc: topic-led explanations and continuous reading of long notes. */
.atp-reading.inalloc-reading .atp-chain {
  gap: 0;
}
.atp-reading.inalloc-reading .atp-chain > .atp-step + .atp-step {
  margin-top: 1rem;
}
.atp-reading.inalloc-reading .atp-spread {
  margin-bottom: 2rem;
}
.atp-reading.inalloc-reading .atp-notes {
  max-height: none;
  overflow: visible;
  padding-right: 0;
}
.atp-reading.inalloc-reading .atp-step p + p {
  margin-top: 0.65rem;
}
.atp-reading.inalloc-reading .atp-step li {
  margin-bottom: 0.45rem;
  line-height: inherit;
}
.atp-reading.inalloc-reading .atp-step-Reflect + .atp-step {
  padding-top: 1rem;
  border-top: 1px solid var(--hair);
}
.atp-reading.inalloc-reading .inalloc-protocol .atp-notes {
  position: static;
}
@media (min-width: 1101px) and (min-height: 800px) {
  .atp-reading.inalloc-reading:not(.atp-wide-mode) .inalloc-protocol .atp-source {
    position: sticky;
    top: var(--article-toc-top);
  }
}
@media (min-width: 1101px) and (max-width: 1700px) and (min-height: 800px) {
  .atp-reading.inalloc-reading:not(.atp-wide-mode) .inalloc-protocol .atp-source {
    top: calc(var(--article-header-height) + 5rem);
  }
}
@media print {
  .atp-reading.inalloc-reading .inalloc-protocol .atp-source {
    position: static;
  }
}
.deepseek-reading .reading-formula { overflow-x: auto; padding: 0.8rem 0; font-family: var(--mono, monospace); font-size: 0.9em; }
.deepseek-reading .deepseek-quote { margin: 1rem 0 1.5rem; }
.deepseek-reading .atp-notes ol { padding-left: 1.25rem; }
</style>

<div class="atp-reading inalloc-reading deepseek-reading" id="atp-reading-root">

<div class="atp-meta-card">

<p class="atp-lede">论文<strong>Insights into DeepSeek-V3: Scaling Challenges and Reflections on Hardware for AI Architectures</strong>里面的insights我认为在DeepSeek强大的学术和工程背景下对于当下的大模型时代有着很强的学习和指导意义，因此暑假趁着假期抽空读了读，很有意思的是我并未在这篇论文挂arxiv的第一时间就拜读（虽然有了解），而是过了一段时间，看了一下网络领域的一些其他顶会或者参加了一些会议以后再回头看这篇文章，里面的很多point和研究想法可以说和当前的一些研究方向高度符合，所以读论文的过程是“深有感触”，于是记录一下分享一下我认为很不错的insight</p>

<p>不过，本以为网络系统领域的发展（从infrastructure的角度）可做的点已经不多了，但是读了论文反而激发了本小白的自信心，可做的东西有趣的东西还是很多的。</p>

<div class="atp-biblio">
<em class="atp-paper-title">Insights into DeepSeek-V3: Scaling Challenges and Reflections on Hardware for AI Architectures</em>
<span>Chenggang Zhao 等 · <strong class="atp-paper-venue">ISCA 2025</strong></span>
<span class="atp-biblio-links"><a href="https://doi.org/10.1145/3695053.3731412" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/1940062849008379451" target="_blank" rel="noreferrer">知乎原文 ↗</a></span>
</div></div>

<div class="atp-toolbar"><div class="atp-view-btns">
<button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
<button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
</div></div>

## 带宽吞吐量决定推理速度的上限

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§2.3.2 · 通信量与带宽 · p.4](figures/02-bandwidth-model.svg "§2.3.2 · 通信量与带宽 · p.4")

</div>
<div class="atp-source-card">

![Fig. 1 · MoE 部分 · p.3](figures/01-deepseek-moe.png "Fig. 1 · MoE 部分 · p.3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>关于推理速度限制，论文提出一个看法：专家并行可以实现理想的快速推理，但是 tokens 需要通过 all-to-all 的方式在整个网络中传输。</p><p>因此模型的推理速度受到两个方面的影响：</p><ul><li><strong>每个 worker 计算 token 的速度</strong>；</li><li><strong>网络互联传输 tokens 的速度，节点之间的互联带宽影响整体性能。</strong></li></ul>

</div>
<div class="atp-step">

<p>以一个案例为例：</p><p>针对Deepseek-V3的架构:</p><p>all-to-all 过程分为两步：</p><ol><li>第一步是从输入/路由进入后的 dispatch，该阶段用的精度是 <strong>FP8</strong>；</li><li>第二步是 combine，该阶段用的精度是 <strong>BF16</strong>。</li></ol><p>为了提高吞吐，DeepSeek 使用两个微批次重叠计算与通信。</p><p>假设系统一次处理的 input 是 32 个 tokens，每个 token 由一个含有 7K 个 value 的 vector 表示，网卡间 IB 的带宽是 400 Gbps，换算成 Bytes 是 50 GB/s；图中绿色的专家是共享的，蓝色的是需要路由选择的。</p><p>假设 tokens 每次都需要 dispatch 给 1 个共享专家和 8 个需要路由选择的专家，结合数据量和带宽来计算通信时间，应该如下（与原文计算相同）：</p><p class="reading-formula">(1 Byte + 2 Bytes) × 32 × (8 + 1) × 7K ÷ 50 GB/s = 120.96 μs</p>

</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§2.3.2 · 理论 TPOT 与假设 · p.4、5](figures/03-theoretical-tpot.svg "§2.3.2 · 理论 TPOT 与假设 · p.4、5")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p><strong>120.96 μs 已经包含 dispatch 与 combine 两次通信。</strong></p><div class="atp-arrow" aria-hidden="true">↓</div><p>论文进一步采用双微批次重叠的理想情形，计算每层时间为 <strong>120.96 μs × 2 = 241.92 μs</strong>。DeepSeek-V3 一共 61 层，则 <strong>TPOT = 14.76 ms</strong>。</p>

</div>
<div class="atp-step">

<p>而当节点间互联通信的带宽是7200Gbps时：</p><p><strong>理论 TPOT 约 0.82 ms，约 1200 tokens/s。</strong></p><p>这里的 67 tokens/s 和 1200 tokens/s 都是上述理想假设下的理论上限，后者也没有实测验证；实际推理还受到计算、通信延迟和带宽利用率的影响。</p>

</div>
<div class="atp-step">

<p>因此带宽吞吐量很大程度上决定了tokens的生成速度</p>

</div>
</div>
</aside>
</div>

## 量化设计

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§3.1.1–3.1.2 · 累加精度与量化开销 · p.5、6](figures/04-fp22-accumulation.svg "§3.1.1–3.1.2 · 累加精度与量化开销 · p.5、6")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>针对 Hopper GPU Tensor Core 的 FP8 累加，论文阐述了其精度限制：</p><p>对于需要累加的乘积，Tensor Core 首先<strong>按最大指数对齐</strong>：将 32 个尾数乘积右移，然后保留<u>最高的 13 个小数位</u>进行累加，最后以 FP22 的形式保存中间结果（<strong>1 个符号位、8 个指数位、13 个尾数位</strong>）。</p><p>目前看来有几点缺点：</p><ol><li>累加精度是固定的，在对齐过程中只保留最高 13 个小数位，有时会损失精度；</li><li>相应的细粒度量化方法实际上有时会引入解量化的开销。</li></ol>

</div>
<div class="atp-step">

<span class="atp-tag">（理解批注）</span><p>论文提出了建议，但我认为大部分还是针对 Tensor Core 进行阐述：即<strong>提高累加精度，或者设计一种可配置的方式来配置累加精度</strong>。</p>

</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§3.2 · LogFMT 编码与验证 · p.6](figures/05-logfmt-encoding.svg "§3.2 · LogFMT 编码与验证 · p.6")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>因此考虑了一种<strong>LogFMT-nBit</strong>的技术：</p><p>通过存储数值的对数，将一定范围的数值压缩到n-bit中，简单来说就是通过确定最大最小值，以及区间和步长step将原数值近似，基本步骤如下：</p><ol>
<li>将非零数值的绝对值取 log，找到最大 MAX 和最小 MIN。</li>
<li>MIN 编码成 S00…01，MAX 编码成 S11…11，value = 0 编码成 S00…00（其中 S 是符号位，表示正负）。</li>
<li>则区间是 MAX − MIN，step = (MAX − MIN) / (2<sup>n−1</sup> − 2)。这里 n − 1 是因为去掉符号位，减 2 对应保留零编码后，非零码点之间的间隔数。</li>
<li>对区间内的数值，<strong>非零编码 K 从 1 开始</strong>，对应重建值 exp(MIN + step × (K − 1))；论文在<u>原始数值域中选择最近的重建值</u>，而不是直接截断 log 值的索引。</li>
<li>解码即根据 S 符号位确定正负，再计算 exp(MIN + step × (K − 1))。</li>
</ol>
<p>DeepSeek 在约 7B 的稠密模型上模拟 MoE combine：LogFMT-8Bit 的训练精度优于 E4M3/E5M2，增至 10 bit 后与 BF16 combine 相近；但是解码和编码的计算开销会影响通信延迟，因此最终没有使用上该设计。</p>

</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§3.2.1–3.2.2 · 编解码代价与硬件支持 · p.6](figures/06-compression-hardware.svg "§3.2.1–3.2.2 · 编解码代价与硬件支持 · p.6")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>这里论文提出一个 insight：针对FP8，<strong>利用硬件设计一层更专门的压缩：</strong></p><p><strong>当前流程（无原生支持）：</strong></p><ol><li>GPU计算完成，生成<code>FP8</code>格式的数据。</li><li>GPU将这些<code>FP8</code>数据通过PCIe总线发送给网卡（NIC）。</li><li>网卡将这些数据原封不动地通过网络发送出去。</li><li>接收方的网卡收到数据，传给GPU。</li></ol><ul><li><span aria-hidden="true">▸ </span><strong>瓶颈</strong>：第3步中传输的数据量巨大。</li></ul><p><strong>建议的未来流程（有原生支持）：</strong></p><ol>
<li>GPU 计算完成，生成 <code>FP8</code> 格式的数据。</li>
<li>数据在离开 GPU 或进入网卡时，由<strong>专用硬件单元</strong>进行压缩或低精度编码，减少 GPU 执行编码的开销。</li>
<li>网卡将<strong>体积更小</strong>的数据通过网络发送出去。</li>
<li>接收方的网卡或 GPU 内部的<strong>专用硬件解码单元</strong>，将收到的数据转换成后续计算支持的格式。</li></ol><p>这里是对论文硬件原生压缩方向的理解；LogFMT 属于有精度取舍的数值编码，不意味着可以无损恢复原始 FP8 值。</p>

</div>
</div>
</aside>
</div>

## 节点限制路由

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§4.3 · Node-Limited Routing · p.7](figures/07-node-limited-routing.svg "§4.3 · Node-Limited Routing · p.7")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>由于H800的<strong>服务器内 GPU</strong>互联带宽和<strong>服务器之间</strong>的带宽的差距过大（<strong>4：1</strong>），提出一种Node-Limited Routing的方式来改变路由策略：即有策略地分组专家到服务器中，每次专家路由<strong>最多只会激活4个服务器</strong>，以此来减少外部服务器的通信，但是一个服务器内可以激活多个专家。</p><div class="atp-arrow" aria-hidden="true">↓</div><p>基于此方式：可以只通过慢速的IB网络<strong>发送一次</strong>token数据到那台服务器。</p><p>数据到达后，那台服务器可以利用其<strong>快4倍的内部NVLink</strong>，将这份数据分发给它内部的多个目标 GPU。</p>

</div>
<div class="atp-step">

<span class="atp-tag">（理解批注）</span><p>实际上我认为这种策略性的设计是<strong>最简单高效的</strong>，尽管其中的分组group等配置需要有合适的算法设计，但是设计的方案思路是<u>直观并且逻辑上自洽</u>。这是我读这段的直观感受，但是厉害的researcher就可以很准确的找到系统的缺陷，并量化。</p>

</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§4.4.1 · SM 的通信开销 · p.7](figures/08-sm-overhead.svg "§4.4.1 · SM 的通信开销 · p.7")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>利用服务器内的 NVLink 进行 token 的传送，需要使用到 SM。</p><p>因此 SM 会需要负责两块工作：</p><ul><li><strong>message handling，处理网络消息相关操作</strong>；</li><li><strong>利用 NVLink 在 GPU 间传送数据。</strong></li></ul><p>这会占用 SM 的计算资源，也可能影响推理效率。</p><div class="atp-arrow" aria-hidden="true">↓</div><p>基于这种考虑，DeepSeek 在训练阶段用 Node-Limited Routing 降低 IB 流量、提高吞吐；在线推理的 EP all-to-all 则完全通过 <strong>NIC RDMA 完成</strong>，减少 SM 资源争用。这是通信实现方式的差别，不意味着训练不关心延迟，或者训练不用 RDMA。</p>

</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§4.4.2 · 通信硬件的职责 · p.7、8](figures/09-communication-offload.svg "§4.4.2 · 通信硬件的职责 · p.7、8")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>这里的系统设计和软硬件设计实际上是针对scale-out/up和GPU来考虑的，通信的任务落到GPU上，难免会造成计算资源的浪费，因此论文也提出几点针对系统和软硬结合的insight：</p><ul><li><strong>Unified Network Adapter/Dedicated Communication Co-Processor</strong>：针对网卡或者I/O设备进行专门的设计，实际上可以专门针对网卡进行网络通信的适配，目前网卡还只是停留在服务器间通信，服务器内部使用NVlink来传送tokens，为了使得tokens在服务器内部传输不占用SM的资源，可以将该任务卸载到网卡上，即网卡既承担scale-out的工作又承担scale-up的工作，专注于交换的功能，从而释放SM的计算能力，专注于计算。</li><li><strong>Hardware Forwarding, Broadcast and Reduce Mechanisms</strong>：硬件直接集成集合通信的动作，而不是从软件层面去进行集合通信。</li><li><strong>Hardware Synchronization Primitives</strong>：这一点让我想到可编程的硬件同步和报文乱序重排模块，这更多的是和AI training过程中的流量特征来分析的。</li></ul>

</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§5.1、6.3 · 多路径、乱序与 Adaptive Routing · p.8、12](figures/10-adaptive-routing.svg "§5.1、6.3 · 多路径、乱序与 Adaptive Routing · p.8、12")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>提及包乱序重排主要是和ai训练中的网络负载均衡有关，更标准的说法是Adaptive Routing，这里主要讨论的两个技术点是<strong>packet spraying</strong> 和 <strong>congestion-aware path selection</strong>：</p><ul><li><strong>报文喷洒 (Packet Spraying)</strong>： 这是一种细粒度的负载均衡机制。传统方法通常将同一数据流（Flow）的所有报文固定在单一路径上传输，而Packet Spraying则打破了这一限制。它以单个报文（Per-Packet）为单位，将属于同一数据流的报文“喷洒”到多条不同的可用路径上。这种方式以一种直接、高效的手段将传输压力均匀地分散到各个链路上，从而最大化网络总带宽的利用率。<br>然而，其主要缺点是由于不同路径的物理特性和延迟差异，几乎必然会导致<u>报文乱序（Out-of-Order Packet Arrival）</u>，这对依赖报文顺序的协议（如TCP）带来了严峻挑战</li><li><strong>拥塞感知路径选择 (Congestion-Aware Path Selection)</strong>： 与Packet Spraying的“盲目”分发不同，这是一种更为智能的路由策略。它通过实时监控和感知各条路径的负载状况（如队列深度、链路延迟或显式拥塞通知），动态地做出路由决策。其核心思想是灵活地将新的数据流或报文优先分配给当前负载压力最小、最通畅的路径。通过主动规避拥塞，该技术能有效降低网络延迟和丢包率，但其实现需要更复杂的网络状态监控和决策机制。</li></ul>

</div>
</div>
</aside>
</div>

## 访存通信语义卸载

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§6.4 · 访存顺序与 RAR · p.12](figures/11-memory-ordering.svg "§6.4 · 访存顺序与 RAR · p.12")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<p>论文里面提及的 memory 读写，有一点我认为说得挺有道理：基于 load/store 和 RDMA read/write 的通信，需要一种延迟更低的方式保证访存顺序。</p><p>目前发送方在写完数据后、更新通知 flag 前，可能需要显式 memory fence。</p><div class="atp-arrow" aria-hidden="true">↓</div><p>这会造成额外的 round-trip time（RTT）延迟，也可能<u>暂停发出操作的线程</u>，阻碍在途 store，降低吞吐。</p>

</div>
<div class="atp-step">

<p>因此论文针对这点的 insight，是<strong>把顺序保证放到接收端硬件</strong>，通过 acquire/release 等语义和硬件处理来减少额外的同步开销。</p><p><span class="atp-tag">（理解批注）</span>我当时想到：某些点上是否类似于时间敏感网络 TSN？这是阅读时的联想，两者关注的保证并不相同——这里主要讨论访存顺序。</p>

</div>
</div>
</aside>
</div>

</div>

<script>
document.addEventListener('click', function (event) {
  const button = event.target.closest('.atp-view-btn');
  if (!button) return;
  const reading = document.getElementById('atp-reading-root');
  reading.classList.toggle('atp-wide-mode', button.dataset.view === 'wide');
  reading.querySelectorAll('.atp-view-btn').forEach(function (item) {
    const active = item === button;
    item.classList.toggle('active', active);
    item.setAttribute('aria-pressed', String(active));
  });
});
</script>
