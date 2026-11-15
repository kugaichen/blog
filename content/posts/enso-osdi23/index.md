---
title: Ensō：从 packet buffer 到流式 NIC 接口
date: 2024-05-28
series: Paper Reading
slug: enso-osdi23
description: 沿着数据重组、缓存局部性和描述符开销，理解 Ensō 如何重做 NIC 与应用之间的通信接口。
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

/* Ensō: topic-led explanations and continuous reading of long notes. */
.atp-reading.enso-reading .atp-chain {
  gap: 0;
}
.atp-reading.enso-reading .atp-chain > .atp-step + .atp-step {
  margin-top: 1rem;
}
.atp-reading.enso-reading .atp-spread {
  margin-bottom: 2rem;
}
.atp-reading.enso-reading .atp-notes {
  max-height: none;
  overflow: visible;
  padding-right: 0;
}
.atp-reading.enso-reading .atp-step p + p {
  margin-top: 0.65rem;
}
.atp-reading.enso-reading .atp-step li {
  margin-bottom: 0.45rem;
  line-height: inherit;
}
.atp-reading.enso-reading .atp-step-Reflect + .atp-step {
  padding-top: 1rem;
  border-top: 1px solid var(--hair);
}
.atp-reading.enso-reading .enso-protocol .atp-notes {
  position: static;
}
@media (min-width: 1101px) and (min-height: 800px) {
  .atp-reading.enso-reading:not(.atp-wide-mode) .enso-protocol .atp-source {
    position: sticky;
    top: var(--article-toc-top);
  }
}
@media (min-width: 1101px) and (max-width: 1700px) and (min-height: 800px) {
  .atp-reading.enso-reading:not(.atp-wide-mode) .enso-protocol .atp-source {
    top: calc(var(--article-header-height) + 5rem);
  }
}
@media print {
  .atp-reading.enso-reading .enso-protocol .atp-source {
    position: static;
  }
}

/* Original animations share the existing ATP figure-and-notes layout. */
.atp-reading.enso-reading .enso-motion video {
  display: block;
  width: 100%;
  max-width: 100%;
  height: auto;
  border: 0;
  border-radius: 0;
  background: #fff;
}
.atp-reading.enso-reading .enso-steps {
  margin: 0.55rem 0 0;
  padding-left: 1.25rem;
}
.atp-reading.enso-reading .enso-steps + p {
  margin-top: 0.65rem;
}

/* Keep playback controls outside the wide, shallow source animations. */
.enso-reading .enso-video-controls { display: flex; align-items: center; gap: .55rem; min-height: 34px; margin: .25rem 0 .4rem; color: var(--muted); font-family: var(--article-sans); font-size: 11px; }
.enso-reading .enso-video-controls button { display: inline-flex; justify-content: center; align-items: center; width: 32px; height: 32px; padding: 0; border: 0; background: transparent; color: var(--accent); font: inherit; font-size: 16px; cursor: pointer; }
.enso-reading .enso-video-controls button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.enso-reading .enso-video-controls input { flex: 1; width: 0; min-width: 0; height: 20px; margin: 0; accent-color: var(--accent); cursor: pointer; }
.enso-reading .enso-video-controls output { min-width: 4.8rem; text-align: center; font-variant-numeric: tabular-nums; }
.enso-reading video:fullscreen { width: 100vw; height: 100vh; object-fit: contain; background: #fff; }
@media print { .enso-reading .enso-video-controls { display: none; } }
</style>

<div class="atp-reading enso-reading" id="atp-reading-root">
<div class="atp-meta-card">
<p class="atp-lede">网卡卸载和软件网络处理都在进步，连接两者的接口却仍围绕固定大小的 packet buffer 组织数据。Ensō 把接口改为<strong>直接存放数据的连续流</strong>，沿着数据重组、缓存访问与描述符开销这三个问题，重新设计 NIC 与应用的通信和同步。</p>
<div class="atp-biblio">
<em class="atp-paper-title">Ensō: A Streaming Interface for NIC-Application Communication</em>
<span>Hugo Sadok、Nirav Atre 等 · <strong class="atp-paper-venue">USENIX OSDI 2023</strong></span>
<span class="atp-biblio-links"><a href="https://www.usenix.org/conference/osdi23/presentation/sadok" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://enso.cs.cmu.edu/" target="_blank" rel="noreferrer">开源项目 ↗</a><a href="https://zhuanlan.zhihu.com/p/698861093" target="_blank" rel="noreferrer">原始笔记 ↗</a></span>
</div>
</div>
<div class="atp-toolbar"><div class="atp-view-btns">
<button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
<button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
</div></div>

## 前言

<p>当时因为课程汇报一直在看这篇论文，一开始只是被第三作者Zhipeng Zhao所吸引（之前有看该作者一作的文章Pigasus，觉得写的很不错，所以对该作者很感兴趣，有趣的是当时看的时候他还在CMU读 PhD，第二次看相关工作的时候他已经去微软了，真大佬），同时也因为这篇是CMU的工作，所以选了这篇文章进行精读（对于我来说真的算精读了，菜...)。</p>

<p>这篇文章是CMU、NYU、微软、Intel 等机构合作，但其实多位作者来自 CMU，该文章被系统领域的顶会 OSDI收录，并且凭借着论文和出色的开源工作一举拿下了当年的最佳论文奖和 Distinguished Artifact Award，秉持着对论文的好奇和该工作荣耀下的崇拜和向往，我开始对论文进行了“绞尽脑汁”地阅读。</p>
<p>实际上阅读这篇文章对于我个人来说有些许难度，这篇文章做的工作可见是非常solid非常系统的，需要对基础知识还有网络领域有较好的理解和沉淀才能get到论文中的许多设计和改进，不然读起来就是感觉idea很简单，但是背后的trade-off和trick就是完全难以get，所以这也导致我阅读完这篇文章，想把自己阅读完以后的想法分享出来记录甚至讨论一下。</p>

<p>两项奖项见 <a href="https://www.cs.cmu.edu/news/2023/enso">CMU 的项目报道</a>。</p>

## 背景

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![高性能网络技术的两种趋势与瓶颈](figures/ppt-03-background.png "两端的优化与中间接口 · 原 PPT 3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>该篇论文讨论的是在网卡(NIC)和CPU（CPU 软件）之间的通信，当下随着网络技术的不断发展，在硬件层面，网卡/智能网卡对于软件应用的卸载越来越成熟，且硬件端和软件/CPU端的通信的带宽峰值也在不断提升；而在软件层面，为了规避内核态实现网络功能的复杂性，绕过Linux内核的用户态实现网络处理技术也越来越成熟。这两个方面都体现了当下高性能网络技术的<strong>两种发展趋势</strong>：</p><ul><li>硬件网卡对于软件应用的功能卸载。</li><li>CPU 软件旁路内核，通过用户态实现网络处理功能。</li></ul>
<p>而软硬件协同是一个系统工作，两种趋势的发展却意外的&quot;揭露&quot;了&quot;中间平面&quot;的性能受限：就好比蓄水池的两端蓄水池建设的容积越来越大，蓄水的流速越来越快，但<strong>中间的管道却逐渐</strong>&quot;乏力&quot;，限制了部分的蓄水性能。</p>
<p>回到网卡和CPU通信这个话题中，这个管道就是两者进行网络通信的&quot;平面&quot;(interface)，传统的&quot;平面&quot;(interface），使用的是分包和数据拷贝的方法，称之为the packetized interface，最大的特点是只支持<u>固定大小的buffer</u>进行网络通信的数据交换，而这个buffer大小具体有多大，往往是依靠CPU软件的网络协议栈决定的，如 Linux 中常见的 1536 B buffer，以及 DPDK 中的 2 kB buffer，对于当前的网络技术来说，传统的the packetized interface的通信方法逐渐表现出限制NIC和CPU进行通信性能的弊端。</p>
</div><div class="atp-step">
<p>DPDK、mTCP、netmap 是 PPT 列出的软件路径；XDP 则应区分为内核中的快速处理路径。软件还会通过<strong>批量 I/O</strong>分摊单次收发开销，而接口仍以独立 packet buffer 组织数据。</p>
</div>
</div>
</aside>
</div>

## 现状

### 每个 packet 对应一个 buffer

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

<figure class="enso-motion">
<video controls playsinline preload="metadata" poster="media/01-packets-poster.png" aria-label="基本NIC向CPU发包流程">
<source src="media/01-packets.mp4" type="video/mp4">
</video>
<figcaption>逐包交付与独立 buffer · 原始演示</figcaption>
</figure>

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>如上所言，the packetized interface 的最大特点是<strong>只支持固定大小的buffer</strong>进行网络通信的数据交换，在数据交换的过程中，当网卡接收到网络应用中发来的各种数据包packets时，软件预先准备独立 buffer，并通过 descriptor 告知 NIC 可写入的位置，进而通过NIC向CPU发送packet数据包。</p>
</div><div class="atp-step">
<p>这个接口可以支持基本的网络应用，但“100 Gbps 网卡”并不意味着每个应用、每种包长都能达到线速。下面三点关注的是接口本身带来的处理成本。</p>
</div>
</div>
</aside>
</div>

### 问题 1：message 的拆分与重组

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

<figure class="enso-motion">
<video controls playsinline preload="metadata" poster="media/02-message-poster.png" aria-label="message 的拆分与重组">
<source src="media/02-message.mp4" type="video/mp4">
</video>
<figcaption>message 拆分 → 独立 buffer → 重组 · 原始演示</figcaption>
</figure>

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>这个过程描述的是最简单的网络传输场景，但是当考虑higher-level的网络应用场景时，当 NIC 的高层卸载已经能够处理完整 message，而 message 的大小远大于单个 packet buffer，</p>
<ol class="enso-steps"><li>此时packetized interface 仍要求按独立 buffer 交付，将完整的message分包成多packets再传输给CPU中指定好的buffer，</li><li>当所有的包都发送到指定buffer后，<strong>CPU还需要将收到的 packets重新组合起来</strong>，形成完整的message数据。</li></ol>
<p>而在整个传输和接收过程中，存在着数据的拆分，接收，复制等复杂的过程，这个过程会浪费带宽、降低传输效率，同时通过CPU进行数据的重组也浪费了CPU的开销，这就是 packetized interface 引入的问题 1。</p>
</div>
</div>
</aside>
</div>

### 问题 2：scattered buffer 与缓存访问

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![分散的 packet buffer 与缓存访问](figures/ppt-06-scattered.png "分散 buffer 的访问成本 · 原 PPT 6")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>引入的问题2是：独立的 packet buffer 在主存中往往是 scattered buffer，<strong>内存位置并不连续</strong>，进而造成当CPU对不同位置下buffer中的packet数据进行重组时，CPU cache的命中效率降低，命中难度加大，预取器等依赖地址可预测性的优化也更难发挥作用，尤其是针对于需要频繁访问内存数据的应用，这样带来的性能浪费更大。</p>
</div>
</div>
</aside>
</div>

### 问题 3：descriptor 的交换开销

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

<figure class="enso-motion">
<video controls playsinline preload="metadata" poster="media/03-descriptors-poster.png" aria-label="descriptor 与 packet 的交换">
<source src="media/03-descriptors.mp4" type="video/mp4">
</video>
<figcaption>descriptor 与 packet 的交换 · 原始演示</figcaption>
</figure>

</div>

<div class="atp-source-card">

![缓存 miss 与 PCIe 元数据开销](figures/05-motivation-evidence.png "缓存 miss 与 PCIe 开销 · Fig. 2 · p.1008")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>而针对问题3：论文作者设计了一组简单的DPDK-based ping/pong实验，来完整的测试一遍&quot;NIC根据CPU网络应用需求，接收网络数据包并将包传输给CPU&quot;的过程，</p>
<ol class="enso-steps"><li>CPU是通过一个<strong>Ring buffer</strong>来和NIC保持同步的，Ring buffer中缓存的是指向每个缓冲区buffer的描述符(descriptor)，</li><li>在NIC接收到网络需求，向CPU发送接收到的packets之前，CPU 需要先在 RX descriptor ring 中放入描述符，供 NIC 读取，描述符中指定了对应buffer的相关信息，</li><li>NIC 将 packet DMA 到对应 buffer，并写回包含包长等信息的更新后 descriptor，</li></ol>
<p>由于描述符(descriptor)中携带了必须的metadata，所以其传输和交换是必须的，但也必然引入了用于描述符(descriptor)传输和数据交换的带宽和CPU性能开销（论文的单核、3.1 GHz ping/pong 实验使用 100 Gb Intel E810，观察到的最高吞吐约为 40 Gbps）。</p>
</div><div class="atp-step">
<p>应用收到 packet 后，在 <strong>CPU 上修改 payload 的一个字节，再发回网络</strong>。PPT 中关注的两个数值分别是 <strong>L2 cache miss ratio 55%</strong>，以及小包实验中<strong>最高 39% 的 PCIe 读带宽用于 metadata</strong>；它们不是所有缓存层级或所有工作负载的共同结论。</p>
</div>
</div>
</aside>
</div>

## 动机

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

<figure class="enso-motion">
<video controls playsinline preload="metadata" poster="media/04-stream-poster.png" aria-label="packetized interface 到 Ensō pipe">
<source src="media/04-stream.mp4" type="video/mp4">
</video>
<figcaption>packetized interface → Ensō pipe · 原始演示</figcaption>
</figure>

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>分析完上面的问题后，其实不难发现网卡和用户态网络处理方法是存在mismatch的，论文提出使用Ensō pipe来替换the packetized interface的工作，同时实现<strong>streaming abstraction</strong>，不再要求为每个到来的 packet 分配独立的固定大小 buffer，而是在预先分配和映射好的 pipe 中<strong>连续存放数据</strong>，转而使得Ensō pipe可以支持对任意大小data的传输，减少由接口强制分块带来的数据复制开销，以及逐包描述符的交换开销。</p>
</div><div class="atp-step">
<p><strong>从“装 descriptor 的 ring”变成“直接装 data 的 ring”。</strong> 同一条 Ensō pipe 可以承载 raw packets、messages 或 TCP bytestream；具体格式取决于应用和 NIC 已实现的 offload。这里的“任意大小”是接口的数据抽象，单次可用数据仍受 pipe 容量约束。</p>
</div>
</div>
</aside>
</div>

## 通信与同步实现

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

<figure class="enso-motion">
<video controls playsinline preload="metadata" poster="media/05-sync-poster.png" aria-label="NIC 与 CPU 的流式通信和同步">
<source src="media/05-sync.mp4" type="video/mp4">
</video>
<figcaption>NIC 与 CPU 的流式通信 · 原始演示</figcaption>
</figure>

</div>
<div class="atp-source-card">

![NIC和CPU的基本通信同步实现](figures/09-rx-notification.png "RX pipe 与独立 notification buffer · Fig. 4 · p.1010")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>丢弃了描述符(descriptor)，那NIC和CPU之间的通信同步该如何实现呢？</p>
<p>Ensō 围绕独立 notification buffer 实现两种通知机制：<strong>reactive notifications</strong>和<strong>notification prefetching</strong>，NIC 和 CPU 通过各自维护的 head/tail 指针，以及 notification 与 MMIO 更新，协同访问连续的 pipe buffer，可以理解为在Ensō pipe中一方总是在<u>&quot;追赶&quot;</u>另外一方，让通知节奏跟随数据消费速度，尽量保持高带宽和高效的处理速率（具体的通信同步在后文会详细说明）。</p>
</div><div class="atp-step">
<p><strong>通知与数据分开。</strong> 一条 RX notification 可以报告同一 pipe 中多块连续数据，并携带 pipe ID、最新的 <code>TailNIC</code> 和有效标志。一个线程可通过同一个 notification buffer 观察多条 pipe。</p><p><strong>Notification prefetching</strong> 则允许软件提前向 NIC 请求更新；低延迟模式可以在处理当前 pipe 时预取下一条 pipe 的通知，减少等待一次 PCIe 往返的机会。</p>
</div>
</div>
</aside>
</div>

## 具体实现

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![软硬件实现](figures/ppt-12-implementation.png "FPGA、用户态库与内核模块 · 原 PPT 12")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>Ensō在软硬件层面都进行了实现：</p><p>硬件由 FPGA SmartNIC 实现，软件由 userspace library 和 kernel module 组成。应用经用户态库请求新的 pipe 与 notification buffer，内核检查权限、完成分配并映射到应用地址空间。</p><p>通常每个线程使用一个 notification buffer，并可管理多条 pipe。RX/TX 可以分别分配，也可以映射到同一内存区域，便于原地修改数据后直接回发。</p>
</div>
</div>
</aside>
</div>

### RX pipes

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![RX pipes 实现](figures/08-rx-datapath.png "NIC RX datapath · Fig. 6 · p.1012")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">（理解批注）</span>
<ol class="enso-steps"><li>对于 RX pipes：其中的 <strong>RX Ensō Pipe Manager</strong> 负责维护 pipe 的物理地址、<code>HeadSW</code>、<code>TailNIC</code>、所属 notification buffer ID，以及 notification status 等状态。</li><li>当数据到达 RX 通路时，会同时带有对应的 pipe ID 和数据长度等 metadata。下图中的多个 Pipe Manager 用于并行处理不同 pipe 的状态。Manager 根据 pipe ID 检查已有 buffer 的剩余空间，并推进 <code>TailNIC</code>；数据本身进入 Data FIFO，随后由 DMA Engine 写到 host memory。</li><li>是否发送 notification 由 reactive notification 机制决定。需要发送时，Pipe Manager 把 notification buffer ID 和通知标志交给 <strong>RX Notification Buffer Manager</strong>，后者向 DMA Engine 发出通知请求。</li></ol>
<p>这里需要强调：连续存放数据的是<strong>每条 pipe 自己的 ring buffer</strong>；多条 pipe 可以共享 notification buffer，但这并不意味着它们按 ID 拼成同一片连续地址空间。Notification Buffer Manager 每个请求消耗一个硬件周期，需要发送通知时再多一个周期。</p><p>仍可以用原来那个“追赶”的理解：在每条 RX pipe 中，<code>HeadSW</code> 追赶 <code>TailNIC</code>。NIC 写入多少<strong>字节</strong>，tail 就推进多少；软件处理并释放数据后，head 再推进。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Reactive notifications 的触发条件](figures/10-reactive-notifications.png "Reactive notification 规则 · Fig. 5 · p.1011")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>“追上”不触发新通知，而是说明 pipe 已空。</strong> status 是每条 RX pipe 的状态，不是等所有 pipe 同时归零的全局条件。</p>
<ul><li>新数据到达且 <code>status = 0</code>：发送 notification，并置 <code>status = 1</code>。</li><li>软件更新 <code>HeadSW</code> 后，如果它等于 NIC 的最新 <code>TailNIC</code>：把 status 清零，不再发送新通知。</li><li>如果两者不等：说明还有软件尚未获知的数据，发送包含最新 tail 的 notification。</li></ul>
<p><code>NotificationHeadSW</code> 在软件消费 notification 后推进；它与释放 pipe 数据的 <code>HeadSW</code> 是两套不同的指针。</p>
</div>
</div>
</aside>
</div>

### TX pipes

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

<figure class="enso-motion">
<video controls playsinline preload="metadata" poster="media/06-tx-poster.png" aria-label="TX 请求与完成过程">
<source src="media/06-tx.mp4" type="video/mp4">
</video>
<figcaption>TX 请求与完成 · 原汇报演示，机制核对见右侧</figcaption>
</figure>

</div>
<div class="atp-source-card">

![TX pipes 实现](figures/11-tx-datapath.png "NIC TX datapath 与配置路径 · Fig. 7 · p.1012")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">（理解批注）</span>
<ol class="enso-steps"><li>对于 TX pipes：CPU 首先在 TX notification buffer 中放入发送请求，再通过 MMIO 推进 <code>NotificationTailSW</code>。<strong>TX Notification Buffer Manager</strong> 请求 DMA 读回这条 notification，DMA response 进入 Notification FIFO。</li><li>Manager 消费 notification 后，再请求 DMA 读取对应 Ensō pipe 中的数据；数据到达后进入 Data FIFO。整个过程中，<strong>Completion Monitor</strong> 根据待处理字节数跟踪每个请求，而不是在收到请求时重新分配 pipe。</li><li>当请求完成后，Completion Monitor 通过 DMA Engine 向 host memory 写回 TX completion；完成通知覆盖原发送通知并翻转完成标志，软件据此识别完成。</li></ol>
<p><strong>Configuration FIFO 属于配置路径。</strong> 它接收配置 notification，例如建立新 pipe 时配置 NIC flow table；它不是每次 TX 完成后清除 status 的通路。</p>
</div>
</div>
</aside>
</div>

## 实验

<p>论文针对Ensō实现进行了实验测试：</p>

<p>论文的测试机使用 3.1 GHz Intel Core i9-9960X；Ensō 运行在 Intel Stratix 10 MX FPGA NIC 上，基线为 Intel E810 + DPDK，均连接 100 Gb Ethernet。测试机使用 PCIe 3.0。以下保留原文重点讨论的三组微基准。</p>

### 实验 1：packet processing 速度

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![不同核场景下Enso和DPDK对于包处理速度的对比实验](figures/12-echo-rate.png "Raw packet rate · Fig. 8 · p.1013")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>实验1：CPU 应用经 NIC 收到 packets，在 CPU 上改变 payload 后，再通过 NIC 回发，通过该实验来对Ensō的processing速度进行测试，实验的对象是基于Ensō进行网络传输的端系统，以及基于DPDK进行网络传输的端系统。</p><p>结论：基于Ensō进行网络传输的端系统在<strong>单核</strong>的情况下，就可以达到线速100 Gbps（64 B 小包，148.8 Mpps），</p>
<p>与之相比，基于DPDK进行网络传输的端系统在核的数量小于等于2时，还能随着核数量的增加提高包处理速度，但当<strong>核数量大于2以后</strong>，由于PCIe用于进行包处理的带宽不足，导致包处理速度降低，这是由于相当一部分 PCIe 带宽还要传输 descriptor metadata导致的。</p>
</div><div class="atp-step">
<p>横轴是 CPU 核数，纵轴是 Mpps，虚线表示 100 Gb Ethernet 的包速率上限。这里测量的是<strong>零丢包吞吐</strong>；E810 超过两核后受 PCIe 限制，增加核数会加剧丢包，因而可维持的零丢包吞吐反而下降。</p>
</div>
</div>
</aside>
</div>

### 实验 2：连续布局对 cache 的影响

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![不同端系统下的多级cache命中丢失率](figures/13-cache-table.png "缓存访问与吞吐对比 · Table 1 · p.1014")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>实验2：CPU 应用经 NIC 接收 packets 并修改 payload，但不再回发，这个实验是为了比较Ensō对于cache命中率的提升，为了进行该实验，论文还实现了Chaotic Ensō pipe，即人为改变相邻数据在内存中间隔的 Ensō 版本，实验的对象是：基于Ensō进行网络传输的端系统，基于Chaotic Ensō进行网络传输的端系统，基于DPDK进行网络传输的端系统。</p><p>结论：</p>
<ul class="enso-steps"><li>可以发现基于Ensō进行网络传输的端系统<strong>L1d 和 L2 cache miss ratio 都最低</strong>；</li><li>观察Chaotic Ensō：<strong>L1cache miss率最高</strong>，进而导致CPU更多的对L2 cache的访问，最终导致包处理开销增大，同时由于更多的对L2 cache进行访问，可以发现其访问操作的总次数远高于Ensō，而L1 cache的访问总次数远低于Ensō；</li><li>观察E810 NIC：由于每个 packet 还需要访问对应 descriptor，从而导致cache访问次数最多，且由于缓存地址不连续，而导致cache命中丢失率较高，最终导致性能下降。</li></ul>
</div><div class="atp-step">
<p>性能顺序为 <strong>Ensō（100.0 Gbps）&gt; E810（41.1 Gbps）&gt; Chaotic Ensō（38.0 Gbps）</strong>。表中的 miss/total 是各自在零丢包吞吐下测得的计数，10 次运行取平均，每次 10 秒；不同系统处理的数据量并不相同。三者 LLC miss 都很少，不能把“Ensō 最低”泛化到所有层级。</p>
</div>
</div>
</aside>
</div>

### 实验 3：PCIe 带宽与 Goodput

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Enso和DPDK用于包传输的读写带宽](figures/14-pcie-bandwidth.png "PCIe 带宽利用率与 Goodput · Fig. 10 · p.1015")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>实验3：外部 packet generator 以线速发包，CPU 应用经 NIC 收到后回发（本实验<strong>允许丢包</strong>），进而测试不同网络传输实现下用于接收packets的最大带宽。</p>
<p>对于该实验，是持续向 CPU 提供收发负载，每一级的cache会实时不断的进行更新缓存，从而极其考验cache的命中效率以及packets的传输效率，其中Goodput是指<strong>只用于包传输的PCIe带宽</strong>。实验的对象是基于Ensō进行网络传输的端系统，以及基于DPDK进行网络传输的端系统。</p><p>结论：在单核情况下，基于DPDK进行网络传输的端系统受 CPU 处理能力限制，host memory 中可用接收 buffer 不足，进而导致 NIC 丢包，从而带宽峰值低，Goodput带宽峰值低；</p>
<p>多核情况下，基于DPDK进行网络传输的端系统因为部分带宽用于描述符传输，导致Goodput低。</p>
</div><div class="atp-step">
<p>图中柱子是<strong>总 PCIe 带宽</strong>，折线是用于实际 packet 数据的 <strong>Goodput</strong>。RD 指 host memory → NIC，WR 指 NIC → host memory；这里的方向按 DMA 读写定义。</p><p>超过两核后，E810 的 PCIe 读带宽达到 84.1 Gbps，接近此实验中 PCIe Gen3 ×16、64 B 传输的理论上限 85 Gbps。它的 metadata 最高占读带宽 39%，而 Ensō 的 metadata 开销低于 1.2%。100 Gb Ethernet 还包含每包 20 B 开销，因此 64 B packet 的 PCIe Goodput 上限约为 76.19 Gbps。</p>
</div>
</div>
</aside>
</div>

## 阅读感受

<p>阅读这篇文章的感受是国外牛校和顶级企业工作的扎实度和工作量之大，该论文针对软件和硬件的实现编写了许多的代码，而从底层的角度去思考软硬件结合极其考验工作者的知识体系和理解，读这篇论文，我从惊喜到疑惑，再到似懂非懂，仍然有着许多需要我去学习和思考的地方。</p>

<p>正如论文的一作所言：“当你收到一叠信时，如果有人第一时间帮你拆开信封并对信的内容进行分类，可以极大地提高你阅读这些信的速度”，尽管 SmartNIC 已经在替 CPU“拆信”，软件接口却仍假设数据装在“信封”里，也就是仍按 packetized 的方式提供数据，所以他们提出了Ensō，改变了接口处理数据传输数据的方式。</p>

<blockquote><p>&quot;When you receive a bunch of letters, it is faster to read through them if someone has opened all of the envelopes and sorted the letters for you first,&quot; saidHugo Sadok, a Ph.D. student in theComputer Science Department(CSD) and Ensō&#x27;s lead researcher.Although SmartNICs were figuratively opening the letters for the CPU, the software interface that allows the CPU to access data arriving from the network hardware still assumed that it was in envelopes — or packetized.</p></blockquote>
<p>引文来源：<a href="https://www.cs.cmu.edu/news/2023/enso">CMU 对 Ensō 的报道</a>。</p>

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

<script>
(() => {
  const videos = [...document.querySelectorAll('.enso-motion video')];
  const time = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  videos.forEach((video, index) => {
    const controls = document.createElement('div');
    controls.className = 'enso-video-controls';
    controls.innerHTML = '<button type="button" class="enso-play" aria-label="播放动画" aria-pressed="false">▶</button><input type="range" min="0" max="1" step="0.01" value="0" aria-label="动画播放进度"><output>0:00 / 0:00</output><button type="button" class="enso-fullscreen" aria-label="全屏查看动画">⛶</button>';
    video.insertAdjacentElement('afterend', controls);
    video.controls = false;
    const play = controls.querySelector('.enso-play');
    const progress = controls.querySelector('input');
    const output = controls.querySelector('output');
    const update = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      progress.max = String(duration || 1);
      progress.value = String(video.currentTime);
      output.value = `${time(video.currentTime)} / ${time(duration)}`;
      play.textContent = video.paused ? '▶' : 'Ⅱ';
      play.setAttribute('aria-label', video.paused ? '播放动画' : '暂停动画');
      play.setAttribute('aria-pressed', String(!video.paused));
    };
    play.addEventListener('click', async () => {
      if (!video.paused) video.pause();
      else {
        if (video.ended) video.currentTime = 0;
        try { await video.play(); }
        catch { video.controls = true; controls.hidden = true; }
      }
    });
    progress.addEventListener('input', () => { video.currentTime = Number(progress.value); update(); });
    controls.querySelector('.enso-fullscreen').addEventListener('click', async () => {
      video.controls = true;
      try {
        if (video.requestFullscreen) await video.requestFullscreen();
        else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      } catch { video.controls = false; }
    });
    ['loadedmetadata', 'timeupdate', 'play', 'pause', 'ended', 'seeked'].forEach(event => video.addEventListener(event, update));
    video.addEventListener('play', () => videos.forEach(other => { if (other !== video) other.pause(); }));
    video.addEventListener('webkitendfullscreen', () => { video.controls = false; });
    update();
  });
  document.addEventListener('fullscreenchange', () => videos.forEach(video => { video.controls = document.fullscreenElement === video; }));
})();
</script>
