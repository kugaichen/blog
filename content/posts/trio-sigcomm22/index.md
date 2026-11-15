---
title: 读 Trio：实现类论文的故事、机制与实验写法
date: 2026-06-22
series: Paper Reading
slug: trio-sigcomm22
description: 沿着 Trio 的 use case、Microcode workflow、硬件定时器和聚合实验，学习实现类论文怎样把平台能力讲清楚。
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
</style>

<div class="atp-reading inalloc-reading trio-reading" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">一篇侧重于 Network Architecture 和 Aggregation 的文章，值得学习其对硬件架构的组织和描述（虽然没有披露多少细节）。这篇笔记先看<strong>Introduction、workflow 与实验设置的写法</strong>，再看启发个人工作的 timer / REF 机制和聚合延迟实验。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">Using Trio – Juniper Networks’ Programmable Chipset – for Emerging In-Network Applications</em>
  <span>Mingran Yang 等 · <strong class="atp-paper-venue">ACM SIGCOMM 2022</strong></span>
  <span class="atp-biblio-links"><a href="https://doi.org/10.1145/3544216.3544262" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/2052493996505706877" target="_blank" rel="noreferrer">知乎原文 ↗</a></span>
</div>
</div>

<div class="atp-toolbar">
  <div class="atp-view-btns">
    <button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
    <button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
  </div>
</div>

## 引言：先把全文路线讲清楚

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![全文路线与实验配置 · p.634](figures/01-introduction.png "全文路线与实验配置 · p.634")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>论文的 Introduction 的风格是我喜欢的风格，可以学习和模仿。</p><p>在 Introduction 中，这种概述全文写法的方式很清晰。</p><p>这种偏向于实现类的论文：</p><p>在一开始就给出对应的实验环境和配置，是不是更容易突出在做什么？</p>
</div>
<div class="atp-step">
<p><strong>硬件架构与内存 → Microcode → 两个 use case → 实验验证。</strong> §2–3 先说明平台能做什么，§4 用在网聚合展示编程能力，§5 再用 straggler mitigation 展示定时线程的能力。</p><p>紧接着交代 MX480、Tofino 和六台 GPU 服务器，以及三个训练模型，让读者在引言里就知道后面的实现和验证落在哪里。</p>
</div>
</div>
</aside>
</div>

## 用 Use case 带入背景与相关工作

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Use case 1 的引入 · p.639](figures/02-use-case-background.png "Use case 1 的引入 · p.639")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>在第四章用了 USE CASE 来引入在所设计的硬件上的应用测试，这里趁机引入了背景和相关工作介绍。</p><p>论文并没有在第一页就介绍 background，主要原因是论文本身是创新性的架构设计，不是对某个应用或者场景的增量设计，所以 background 和 related work 并没有介绍。我认为在这类论文中的这种思路还是可以参考的，对于 background 和 related work 的部分则是放到了第四章 USE CASE 中进行分别阐述（这种逻辑真的不错）。</p>
</div>
<div class="atp-step">
<p>这里关注的是<strong>应用场景背景的组织位置</strong>：§4 从 data-parallel training、AllReduce 的通信压力讲到已有在网聚合工作。论文的引言仍介绍了领域动机和 PISA 对比，§8 也单列了 Related Work。</p>
</div>
</div>
</aside>
</div>

## Workflow：把执行路径画出来

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 10 · Trio-ML 聚合 workflow · p.640](figures/03-workflow-figure10.png "Fig. 10 · Trio-ML 聚合 workflow · p.640")

</div>
<div class="atp-source-card">

![按 job_id 与 block_id 查找记录 · p.639](figures/04-workflow-records.png "按 job_id 与 block_id 查找记录 · p.639")

</div>
<div class="atp-source-card">

![head 与 tail 的两阶段聚合 · p.640](figures/05-workflow-head-tail.png "head 与 tail 的两阶段聚合 · p.640")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>这种 workflow 形式的图片可以学习一下。</p><p>论文中的 workflow 图可以学习，画得挺好看。这种 workflow + 文字的描述适合放到第三章/第二章（论文的主体部分，对于架构阐述完毕后的工作流），可以起到一个承上启下的作用。</p>
</div>
<div class="atp-step">
<p><strong>查记录 → 聚合 → 判断完成 → 生成结果。</strong> 图 10 把分支、循环和内存访问放在一条执行路径里，能直接对应正文描述。</p><ul><li>每个聚合包由一个线程处理，先提取 <code>job_id</code> 和 <code>block_id</code>。Block record 不存在时，只有找到对应 job record 才创建记录与聚合缓冲区。</li><li>包的前 192 bytes 是 head，已在 LMEM；tail 则要分批读入 LMEM。聚合因此分为 head 处理和 tail 循环，后者每次处理 64 bytes，即 16 个 32-bit 梯度。</li><li>收齐来源后进入结果生成：从 DMEM 聚合缓冲区读出结果，写入 PMEM，再释放 block record 并进入转发。</li></ul><p>图中将<strong>记录查找、数据搬运、计算和退出条件</strong>同时画清楚，读者可以顺着分支核对实现。</p>
</div>
</div>
</aside>
</div>

## Testbed：硬件配置和拓扑一起交代

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 11 · testbed 实物与拓扑 · p.642](figures/08-testbed-figure11.png "Fig. 11 · testbed 实物与拓扑 · p.642")

</div>
<div class="atp-source-card">

![设备配置与分层聚合连接 · p.642](figures/09-testbed-description.png "设备配置与分层聚合连接 · p.642")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>论文进入实验 Evaluation 后的 Testbed 和 Topology 写得非常清晰。</p><p>这部分的 testbed 的阐述可以学习 =&gt; 特别是针对硬件和环境搭建描述的部分。</p>
</div>
<div class="atp-step">
<p><strong>先说设备是什么，再说设备怎样连接。</strong> 六台 ASUS 服务器分别配备 A100 GPU 和 100 Gbps ConnectX5 NIC；MX480 有两张线卡，每张线卡包含三个 PFE。图 11(a) 给实物，图 11(b) 给实验中的逻辑拓扑。</p><p>三个服务器接 PFE<sub>1</sub>，另外三个接 PFE<sub>2</sub>，PFE<sub>4</sub> 作为顶层聚合器。图中<strong>实线表示物理连接，虚线表示内部的分层聚合路径</strong>，与正文逐项对应。</p><p>对 Tofino 的实验，六个服务器接入同一 pipeline，论文同时解释这是当时 SwitchML 实现下避免跨 pipeline recirculation 开销的配置。</p>
</div>
</div>
</aside>
</div>

## Setup：把比较条件摆在一起

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![SwitchML setup · p.642](figures/10-switchml-setup.png "SwitchML setup · p.642")

</div>
<div class="atp-source-card">

![SwitchML setup 的跨栏续文 · p.642](figures/11-switchml-setup-continuation.png "SwitchML setup 的跨栏续文 · p.642")

</div>
<div class="atp-source-card">

![Trio-ML setup · p.642](figures/12-trio-setup.png "Trio-ML setup · p.642")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>Setup 的写法。</p><p>Setup 则是分两段介绍了对比的 setup，我觉得这里更多是因为对比组少，同时硬件实验复现和操作困难，所以这里详细阐述了。对于后续的工作，如果是多组实验对比，这部分可能需要进一步凝练。</p>
</div>
<div class="atp-step">
<p>两段 setup 分别交代基线和自己的系统，先对齐<strong>DPDK + PyTorch</strong>，再说明各自参数与选择依据。</p><ul><li><strong>SwitchML：</strong>采用 SwitchML-256，pool size 为 512；论文说明它使用全部四条 pipeline 的资源，并关闭了会在 straggler 期间造成伪重传的 1 ms 重传功能。</li><li><strong>Trio-ML：</strong>默认每包 1024 个梯度，window 为 4096 个包；straggler 检测使用 100 个 timer threads，timeout 为 10 ms。</li></ul><p>§6.3 再单独改变每包梯度数与 window，检查参数对性能的影响。这样默认配置、选择理由和后续实验能够连起来。</p>
</div>
</div>
</aside>
</div>

## 对个人工作的启发：定时操作

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Trio to the rescue · p.641](figures/06-timer-motivation.png "Trio to the rescue · p.641")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>这里讲述了传统 PISA 架构针对时间戳实现的局限性：主要是报文传输的延迟过高 =&gt; 同时需要控制平面参加。</p><p>=&gt; 这里提出一种纯在硬件过程解决的思路。</p><p>这部分可以使用到个人论文中，突出 PISA 架构或者 Tofino 的局限性 → 在处理超时和时间戳记录上 =&gt; 需要一种新的硬件设计来卸载或者软硬协同设计来加速 =&gt; 优化延迟过大或者控制平面过多参与的开销。</p>
</div>
<div class="atp-step">
<p>这段原文具体讨论的是 <strong>timer-based operations</strong>：例如超时后向服务器发通知，作者指出这类操作在 P4 中需要与交换机控制平面协调。Trio 则能由定时器触发 PPE 上的 Microcode 线程。</p><p>这里的“硬件过程”对应<strong>在片上执行定时线程</strong>；原文没有在这一段测量 PISA 的普通转发延迟。</p>
</div>
</div>
</aside>
</div>

## REF 标记与周期扫描

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![timer threads 与 Recently Referenced 标记 · p.641](figures/07-ref-timer.png "timer threads 与 Recently Referenced 标记 · p.641")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>这里讲述了另外一种设计，即通过 FLAG 和 duration 的方式来触发是否超时，duration 时间内没被访问，则 FLAG = 0，后续会进行超时清理。</p><p>=&gt; 同样是纯在硬件过程解决的思路。</p><p>Trio 论文的解决思路是在其 PFE 中用纯硬件的方式解决，这段只提供了简单的描述，核心是 FLAG。</p>
</div>
<div class="atp-step">
<p>这里的 FLAG 对应每条 hash record 的 <strong>REF 标记</strong>。记录创建或被 lookup 时置 1；定时线程周期性访问记录，<strong>先检查 REF，再将它清零</strong>。</p><p>下一次检查时若 REF 仍为 0，说明上一个扫描间隔内没有访问，便可判断记录 aged out。这个 0 来自扫描线程的清零，随后由“没有新的访问”保持。</p><p>§5 随后的 straggler mitigation 用超时判断触发部分聚合结果，并告知主机实际参与的来源数。</p>
</div>
</div>
</aside>
</div>

## 聚合性能：测量方法、图与解释对应

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 15 · 每 PFE 聚合延迟与速率 · p.644](figures/15-aggregation-figure15.png "Fig. 15 · 每 PFE 聚合延迟与速率 · p.644")

</div>
<div class="atp-source-card">

![聚合延迟的测量方法 · p.643](figures/13-aggregation-latency-method.png "聚合延迟的测量方法 · p.643")

</div>
<div class="atp-source-card">

![延迟与聚合速率的解释 · p.644](figures/14-aggregation-latency-result.png "延迟与聚合速率的解释 · p.644")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>这里对于聚合性能用了一段做这样的描述和实验绘图，可以作为充分实验结果的一部分（突出硬件性能）。</p><p>实验部分利用了一种参数设置对比的方式来阐述一种硬件性能（这里针对的是聚合的延迟）。</p>
</div>
<div class="atp-step">
<p><strong>先控制条件，再解释两条曲线。</strong> §6.3 在没有 straggler 的条件下，用连接到同一 PFE 的四台服务器做 microbenchmark。为估计单线程聚合延迟，作者将 window 设为 1；每次发送 10,000 个包，重复 20 次。</p><ul><li><strong>横轴：</strong>每包梯度数。</li><li><strong>左轴：</strong>平均聚合延迟。每包 64 个梯度时约 30 μs，1024 个时约 200 μs。</li><li><strong>右轴：</strong>梯度数 / 聚合延迟，单位为 gradient/μs；在每包 512–1024 个梯度之间逐渐趋于平缓。</li></ul><p>每包处理的梯度数增加 16 倍，延迟增加约 6.6 倍，说明较大包的单位梯度处理效率更高。这里测的是<strong>这一配置下的 PFE 聚合开销</strong>，随后论文再改变 window，观察并发下的延迟与吞吐。</p>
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
