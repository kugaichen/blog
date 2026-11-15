---
title: 读 Crux：从通信调度到 GPU 利用率
date: 2025-04-22
series: Paper Reading
slug: crux-sigcomm24
description: 从通信争用与 GPU intensity 出发，读 Crux 的路径选择、优先级分配和实验设计。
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

<div class="atp-reading inalloc-reading crux-reading" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">多任务训练中的通信争用，会让已经分配出去的 GPU 等待数据。Crux 从<strong>集群整体的 GPU 利用率</strong>出发，用 GPU intensity 连接通信调度与计算收益。这篇笔记沿着背景、问题、动机和实验，保留阅读时对优先级、路径选择与实验统计的理解和疑问。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">Crux: GPU-Efficient Communication Scheduling for Deep Learning Training</em>
  <span>Jiamin Cao 等 · <strong class="atp-paper-venue">ACM SIGCOMM 2024</strong></span>
  <span class="atp-biblio-links"><a href="https://doi.org/10.1145/3651890.3672239" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/1890052891349350143" target="_blank" rel="noreferrer">知乎原文 ↗</a></span>
</div>
</div>

<div class="atp-toolbar">
  <div class="atp-view-btns">
    <button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
    <button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
  </div>
</div>

## Background

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 2 · DLT 调度工作的分类 · PDF p.2](figures/01-scheduler-figure2.png "Fig. 2 · DLT 调度工作的分类 · PDF p.2")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>调度一直是一个热点问题，很多文章基于“调度”提出了进一步的优化工作：而随着大模型的爆发，调度也出现了新的流量特征，即 DLT 训练过程中的突发性流量和周期少流量等，而对训练和推理时长以及能效的要求使得对于流量的调度成为一个关键问题：</p><p>在此背景下，以往的流量调度工作大部分基于任务优先级进行调度，而本篇文章的出发角度是基于网络通信的角度谈论调度问题，在该分支下，结合前文所描述的 DLT 流量特征，还存在单任务多卡的流量分析和调度（Intra DLT job Communication Scheduler）和多任务多卡的流量分析和调度（Inter DLT job Communication Scheduler），</p><p>而在多任务多卡这一分支，论文对比的 SOTA 方案 CASSINI 只考虑到了每个 DLT 任务的流量模式，忽略了集群本身状态对流量的影响，因此诞生了本文。</p>
</div>
</div>
</aside>
</div>

## Introduction

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 7 · 通信争用对 GPT 迭代时间的影响 · PDF p.3](figures/02-iteration-figure7.png "Fig. 7 · 通信争用对 GPT 迭代时间的影响 · PDF p.3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>文章想要探讨的是在结合 GPU 集群下对多个模型训练的 GPU 利用率的情况下对流量调度的优化问题：</p><p>在大模型训练过程中的 GPU 利用是关于模型训练成本和效率绕不开的一个话题，而作者观察到在同一集群下多模型训练的 GPU 利用率会比单模型训练的 GPU 利用率低9.5%，训练时长也会更多（如下图），从而会造成 GPU 资源利用的不高效以及训练成本的浪费（核心问题）。</p>
</div>
<div class="atp-step">
<p>这个观察对应 <strong>64-GPU GPT 与 16-GPU BERT</strong> 并行训练的案例。论文报告 GPT 迭代时间从 1.53 s 增至 1.70 s；图 7 展示的是迭代时间 CDF，9.5% 来自同段文字对 GPU 利用率下降的报告。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 3 · network forwarding paths 与 intra-host links · PDF p.2](figures/03-contention-figure3.png "Fig. 3 · network forwarding paths 与 intra-host links · PDF p.2")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>当然直观可以感觉出大部分的 GPU 利用率应该都是被通信同步给限制，论文中作者称之为 communication contention，具体表现在如下（如下图）两个方面：a)网络转发路径上的通信争用；b)主机内部 PCIe 链路或 NVLink 上的通信争用；</p><p>同时作者也根据阿里所使用的集群架构进行实验观察到，实际上更多的通信压力都来自于 a）方面，主要是由于 ECMP 带来的哈希冲突（hash collisions）以及链路争用（link contention）→ 本质上还是流量分配不均和负载均衡这类问题。</p>
</div>
</div>
</aside>
</div>

## Motivation and Contribution

<p>因此本篇论文希望改善上述的种种缺点，在介绍具体的 Motivation 和 contribution 之前，作者用一个图来表达了改善通信的重要性。（同时我也觉得这个图可以极好的表达作者的核心思想）。</p>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 8 · 相同等待时长，不同等待 GPU 数量 · PDF p.3](figures/04-priority-figure8.png "Fig. 8 · 相同等待时长，不同等待 GPU 数量 · PDF p.3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>如上图所示，在同一种调度策略下的两种调度例子可以很明显的发现 b)的效果是要优于 a)的，毕竟虽然两种例子下的 GPU waiting 的时间相同，但是 b)中等待的 GPU 个数是更少的，很明显，作者想表达的优化意图是更希望在集群训练过程中，更多的出现 b)这样的情况，也就是 assign high priority to more-used GPU job，因此文章的主要核心其实就是引入了一种 Priority assignment approach 来<strong>优化 GPU 的使用率（Motivation）</strong>。</p>
</div>
<div class="atp-step">
<p>图 8 中两种安排的等待时间段相同，但 (a) 有 <strong>10 个 GPU 等待</strong>，(b) 只有 <strong>1 个 GPU 等待</strong>。这说明仅看等待时长或平均 JCT，不能完整表达集群计算资源的损失。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 9 · GPU intensity 与通信调度的面积表示 · PDF p.4](figures/05-intensity-figure9.png "Fig. 9 · GPU intensity 与通信调度的面积表示 · PDF p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>为了进一步的去做理论验证和设计，作者提出了一种 GPU intensity 的概念（本质就是上图所想表达的 used-GPU 的 number → 不过我这样理解可能有点粗暴），在理论分析过程中当然也要带上 communication 的 flow transmission duration，作者在这里是使用矩形来表征这种优化对象，我觉得也挺直观的（矩形面积之和越大利用率越高）：</p>
</div>
<div class="atp-step">
<p>论文的正式定义是 <strong>I<sub>j</sub> = W<sub>j</sub> / t<sub>j</sub></strong>。W<sub>j</sub> 是每次迭代的计算量；t<sub>j</sub> = max<sub>e</sub>(M<sub>j,e</sub> / B<sub>e</sub>)，即该作业在最慢链路上的传输时长。因此它同时包含<strong>计算量和通信代价</strong>。</p><p>图 9 的矩形宽为传输时长，高为 GPU intensity。在<strong>单瓶颈链路模型和足够长的观察窗口</strong>下，论文证明面积 F<sub>T</sub> 与完成的总计算量 U<sub>T</sub> 渐近等价（§3.2，Theorem 1）。</p>
</div>
</div>
</aside>
</div>

<p>而具体的 contribution 我认为应该是：将优化 GPU 利用率这个问题转换成了一个调度问题（依赖于作者对于 GPU intensity 的分析和抽象）， 同时针对该问题设计了优先级分配算法（哪个 job 应该具备更高的优先级）、路径选择算法（选择压力最小的传播路径），并形成了一个系统，CRUX。</p>

## Experiment and Conclusion

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 23 · 基线与 Crux 各算法组合 · PDF p.10](figures/06-utilization-figure23.png "Fig. 23 · 基线与 Crux 各算法组合 · PDF p.10")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>核心的实验结果我个人感觉比较重要的是有两个：</p><p>1）如下图，与多个其余不同的方法进行了对比，同时将 Crux 的3个 algorithm 拆分来进行对比，full 是包含了 priority compression（针对交换机）的算法（理论会带来一定的 degradation），效果不错，</p><p>但是我另外比较好奇的是实际上 Crux-PS-PA 的效果是最好的（PS : path-selection；PA : priority assignment），但是论文并没有详细介绍 path-selection 的细节（可能我没读明白哈哈哈）。</p>
</div>
<div class="atp-step">
<p>这是 §6.3 的 <strong>trace-based simulation</strong>。图 23(a) 中 Crux-PS-PA 与 Crux-full 均标为 0.62；图 23(b) 分别为 0.51 与 0.50，保留 priority compression 后的性能接近。</p><p>路径选择的描述在 §4.1：按 GPU intensity 从高到低处理作业，为当前作业选择当时最不拥塞的候选路径。这个定位可以接着原来的疑问继续读。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 24 · GPU intensity 分布与集群 GPU 利用率 · PDF p.11](figures/07-distribution-figure24.png "Fig. 24 · GPU intensity 分布与集群 GPU 利用率 · PDF p.11")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>2）是下图进行的实验（我觉得挺有意思），可以展示不同训练过程中的 GPU intensity 的分布情况（很好奇如何测量统计的....太菜了）,实验结果也可以发现很符合前述的理论基础和优化目的。</p>
</div>
<div class="atp-step">
<p>图 24 继续分析两层 Clos 的 trace 仿真。上方曲线是集群 GPU 利用率；下方分别显示 <strong>PCIe–NIC、NIC–ToR、ToR–Aggregation</strong> 三类链路的流量分布，深色代表更高 GPU intensity，白色代表链路空闲。</p><p>关于统计方法，§5 写明：作业 profiling 时临时给予最高优先级，以减少争用干扰；用 GPU、NIC、PCIe 硬件监控在固定时间窗内统计计算和传输，再按迭代数得到 W<sub>j</sub>、t<sub>j</sub>，供 intensity 计算使用。</p>
</div>
</div>
</aside>
</div>

## 总结

<p>这篇文章提出 Crux 以优化集群训练模型环境下多 GPU 之间的通信优化问题，1）首先提出了 GPU intensity 的概念将问题核心转换为一个优化问题；2）为了找到该优化问题下的更优“解”，提出了 GPU intensity based path selection 和 priority assignment 算法，最终在图23的两层 Clos 仿真中，相对 Sincronia 将 GPU 利用率从39%提高到62%，提升23个百分点。</p>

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
