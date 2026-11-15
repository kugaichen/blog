---
title: MCCS：从通信库到多租户集合通信服务
date: 2026-04-15
series: Paper Reading
slug: mccs-sigcomm24
description: 从 MCCS 的服务化动机、接口挑战与实验递进，学习系统论文如何把问题、机制和证据串起来。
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

<div class="atp-reading inalloc-reading" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">把多租户云中的 collective communication 从租户应用里拿出来，交给云侧服务 MCCS 统一实现；这样做是因为租户看不到真实拓扑和共享网络状态，导致现有库式方案很难选对算法、路径和优先级。MCCS 将<strong>拓扑感知、运行时重配置、QoS 和路径工程</strong>统一起来。这篇笔记主要看论文怎样引出服务化的必要性，以及怎样用实验场景逐层解释它的作用。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">MCCS: A Service-based Approach to Collective Communication for Multi-Tenant Cloud</em>
  <span>Yongji Wu 等 · <strong class="atp-paper-venue">ACM SIGCOMM 2024</strong></span>
  <span class="atp-biblio-links"><a href="https://doi.org/10.1145/3651890.3672252" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/2028048766989612000" target="_blank" rel="noreferrer">原知乎笔记 ↗</a></span>
</div>
</div>

<div class="atp-toolbar">
  <div class="atp-view-btns">
    <button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
    <button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
  </div>
</div>

## 引言：为什么集合通信需要服务化

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![从多租户环境的局限引出 MCCS 与服务化收益](figures/01-intro-gap-service.png "Introduction：gap、核心工作与收益 · PDF p.2 / 论文 p.680")

</div>
<div class="atp-source-card">

![MCCS 的实现挑战、评估结果与贡献](figures/02-intro-challenges-evidence.png "Introduction：挑战、结果与 contribution · PDF p.2 / 论文 p.680")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>这篇论文的 Introduction 的逻辑写得很好，可以学习。</p>
<p>介绍相关背景后直接引出了 <strong>GAP</strong>。</p>
<p>租户侧通信库看不到完整物理拓扑和其他租户的负载；初始化时固定的策略，也难以跟随共享网络的变化。即使建立多条连接，ECMP 仍可能把它们送上同一条物理路径。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>紧接着 1/2 句话阐述明白论文核心工作是什么。</p>
<p><strong>保留应用熟悉的 collective 抽象，把实现与控制交给云侧服务。</strong> 服务由掌握底层信息的一方管理，租户应用通过轻量 shim 发起请求。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>然后提及其主要作用（卖点）。</p>
<ul><li>云侧可更换或定制集合通信实现，应用不必随实现变化而修改。</li><li>在 collective 操作层面施加细粒度 QoS。</li><li>利用基础设施内部信息进行优化，同时保留这些信息的私有性。</li></ul>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>然后是核心挑战。</p>
<p>接口兼容、应用与服务之间的同步，以及随集群状态变化的跨层策略，共同构成后续设计的入口。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>最后是实验结果 + contribution。</p>
<p>引言给出的 2.4× 对应测试床上的算法带宽，约 3.4× 对应规模化仿真中的 AllReduce 加速；它们各自支撑不同的实验结论。</p>
</div>
<div class="atp-step">
<p>论文的故事讲得很完整，也很立得住，针对 service 的必要性讲得很流畅，可以进一步学习。</p>
</div>
</div>
</aside>
</div>

## 背景图：通信开销与 ring 顺序

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![不同产品组的训练耗时分解：Idle、Memcpy、Compute 与 Comm](figures/11-training-time-breakdown.png "Fig.2：训练耗时分解 · PDF p.2 / 论文 p.680")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>这个图可以很好地作为突出通信开销的比重在背景或介绍部分，强调通信的优化很重要。</p>
</div>
<div class="atp-step">
<p>Fig.2 把四个产品组的训练时间分成 GPU idle、CPU–GPU memcpy、compute 和 communication。论文使用的是 <strong>exposed（未被重叠隐藏）的时间</strong>：条形中的通信部分直接解释了为什么通信优化会影响训练时间。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![cross-rack ratio 的定义、ring 配置的跨机架开销与 ECMP 问题](figures/12-cross-rack-definition.png "§2.2：cross-rack ratio 与 ECMP · PDF p.3 / 论文 p.681")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>注意两点：</p>
<ol><li>ring-based collective 的顺序会影响开销。</li><li>跨机架 cross-rack 之间的通信会造成更大的通信开销，这种跨机架的流量的衡量一般是 cross-rack ratio。</li></ol>
</div>
<div class="atp-step">
<p>这里的 cross-rack ratio 在论文中有明确口径：<strong>当前 ring 的跨机架 flow 数量 ÷ optimal ring 的跨机架 flow 数量</strong>。ring 顺序若让数据反复跨机架，就会增加这个比值。</p>
<p>在文中的配置下，作业规模增加时，ring 顺序不佳的开销也随之增大；ECMP 还可能让这些流集中到同一条物理路径。前者对应环配置，后者对应路径分配，正好连接后续的 OR 与 FFA。</p>
</div>
</div>
</aside>
</div>

## 设计：先讲目标，再引出两个实现挑战

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Collective Interface 从目标和 NCCL 语义引出内存与同步挑战](figures/03-interface-challenges.png "§4.1 Collective Interface · PDF p.4 / 论文 p.682")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>其次是这篇论文中的第四章 design 在进入细节讨论前的总起分析，主要喜欢最后标注段的风格，<strong>通过提问的方式引出内部实现细节和 gap → 从而突出 motivation</strong>。</p>
<p>先分析 MCCS 主要需要实现哪些目的。</p>
<p>应用要能够调用 collective，计算与通信之间的依赖也必须保留。接口尽量接近 NCCL，是这里明确给出的设计约束。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>这里先对 NCCL 做了一波分析（从 MCCS 的视角）。</p>
<p>解释集中在 CUDA stream：同一条 stream 中的操作按顺序执行，collective 所在的 stream 承载了它与前序计算的数据依赖。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>最后这里是从 NCCL 和 MCCS 的内部细节做分析，从而提出 2 点实现挑战：<strong>1. memory；2. synchronization</strong>。然后在后续对其展开。</p>
<ul><li><strong>Memory：</strong>GPU 内存默认按进程隔离。独立服务怎样访问应用的 GPU buffer，并在上面执行 collective？</li><li><strong>Synchronization：</strong>CUDA stream 属于单个进程。服务与应用分离后，怎样保留原有的执行顺序和依赖语义？</li></ul>
<p>§4.1 随后分别用跨进程内存 handle 和 CUDA event 回答这两个问题：前者共享服务管理的 GPU buffer，后者连接应用计算流与服务通信流之间的等待关系。</p>
</div>
<div class="atp-step">
<p>论文的 introduction 和 design 的细节部分引入的写法非常好，值得学习。</p>
<p>论文对于实现细节部分的图表阐述还是太少，文字描述太抽象，不易理解。</p>
</div>
</div>
</aside>
</div>

## 实验配置：对比组、环境与每个任务

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![规模化仿真的三个对比组与 768 GPU 网络配置](figures/04-simulation-environment.png "§6.5 Simulations：对比组与整体环境 · PDF p.10 / 论文 p.688")

</div>
<div class="atp-source-card">

![仿真任务大小、放置方式、到达参数与重复次数](figures/05-simulation-workloads.png "§6.5 Simulations：任务与到达配置 · PDF p.11 / 论文 p.689")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>介绍实验对比组。</p>
<p>这里对应 §6.5 的规模化仿真。三个对比组依次为 random ring、optimal ring（OR）、OR + fair flow assignment（FFA）。OR 调整环配置，OR + FFA 再为环显式分配网络路径。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>介绍整体实验环境。</p>
<ul><li>768 个 GPU；16 个 spine 与 24 个 leaf 全连接。</li><li>每个 leaf 下 4 台主机；每台主机 8 个 GPU、8 个 NIC。</li><li>网络链路和 NIC 均为 200 Gbps，超售比为 2。</li><li>使用流级模拟器，并假设 per-flow fairness。</li></ul>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step atp-step-Reflect">
<p>然后介绍每个任务的配置。</p>
<ul><li>每次实验运行 50 个 ResNet-50 作业，模型大小 100 MB。</li><li>每个作业以相同概率使用 16 或 32 个 GPU。</li><li>比较 random placement 与 compact placement；后者尽量将同一作业放在同一机架。</li><li>采用 Poisson 到达，原文将参数写为 λ = 200 ms。</li><li>每组重复 5 次，报告每个作业 AllReduce 完成时间的平均加速比。</li></ul>
</div>
<div class="atp-step atp-step-Reflect">
<p><strong>这里的模拟配置也很重要（容易被忽略）。</strong></p>
<p>环配置和路径分配的收益依赖任务怎样放置、是否跨机架，以及网络是否有可利用的多条路径。配置交代清楚，后面的结果才有可解释的范围。</p>
</div>
</div>
</aside>
</div>

## Fig.8：整体利用率与租户间的分配

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![四种多应用设置下的总 bus bandwidth 与各应用占比](figures/06-multi-application-bandwidth.png "Fig.8：128 MB AllReduce，Bus BW · PDF p.9 / 论文 p.687")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>对比实验的数据呈现和对比（针对多租户服务的主题）。</p>
<p><strong>这个图可以学习一下：</strong></p>
<p>类似于在实验中表明：使用了 MCCS 后，面向多租户场景对于某一项测评性能整体上被提升了，在这里是多租户的整体带宽被提升 → 调度使得整体利用率被提高。</p>
</div>
<div class="atp-step">
<p>图中比较四种多应用设置下的 <strong>128 MB AllReduce</strong>。纵轴是各应用的 bus bandwidth（GB/s）：柱子的总高度表示聚合带宽，不同颜色表示各应用获得的份额。</p>
<ul><li><strong>NCCL → NCCL (OR)：</strong>观察环配置优化的作用。</li><li><strong>MCCS (-FFA) → MCCS：</strong>在服务架构之上，观察显式公平流分配的作用。</li></ul>
<p>总高度与颜色比例放在同一张图里，可以同时看<strong>利用率与公平性</strong>。Setup 3 中 A 每台主机使用的 GPU / NIC 数量是 B、C 的两倍，因此作者期望接近 2:1:1 的带宽比例；其余三组期望相同资源份额获得相近带宽。</p>
<p>这些结果来自 4 节点、8 GPU 的测试床。图中误差条按原文标为 95% percentile intervals。</p>
</div>
</div>
</aside>
</div>

## Fig.9：从公平到优先级，再到细粒度调度

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![ECMP、FFA、PFA 与 PFA+TS 下的归一化 JCT](figures/07-qos-jct.png "Fig.9：JCT 以各作业的 FFA 结果归一化，越低越好 · PDF p.10 / 论文 p.688")

</div>
<div class="atp-source-card">

![将一条路径留给高优先级租户 A，B 和 C 共享另一条路径](figures/08-priority-flow-assignment.png "§6.4：PFA 的场景与资源分配 · PDF p.10 左栏 / 论文 p.688")

</div>
<div class="atp-source-card">

![没有剩余路径时，用时间窗口进一步区分 B 和 C](figures/09-time-window-scheduling.png "§6.4：PFA+TS 的场景与必要性 · PDF p.10 右栏 / 论文 p.688")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>案例假设下的实验数据呈现和对比。</p>
<p>这个图可以学习一下（重要的是 <strong>PFA 对比 FFA 和 PFA + TS 这样的区分/定义 + 效果</strong>）：</p>
<p><strong>PFA+TS → PFA → FFA</strong> 是存在递进关系的，分别是更细粒度 → 优先级 → 公平，同时这种关系不是凭空产生，而是在论文中有场景构建描述。</p>
</div>
<div class="atp-step">
<p>A 使用 4 个 GPU 对应 VGG 训练负载，B、C 各使用 2 个 GPU 对应 GPT 负载。论文用采集的训练 trace 驱动流量生成器，比较不同策略下的 JCT；每个作业均以自己的 FFA 结果归一化，<strong>越低越好</strong>。</p>
<ul><li><strong>FFA：</strong>公平分配流量与路径；三个作业各自的归一化基准均为 1。</li><li><strong>PFA：</strong>管理员希望 A 优先于 B、C，于是将两条机架间路径中的一条留给 A，B、C 共享另一条。A 加速，B、C 承担更多竞争。</li><li><strong>PFA+TS：</strong>继续要求 B 优先于 C，同时保持 A 的优先级。此时已没有空闲路径可单独分给 B，因而引入时间窗口调度：让低优先级通信利用高优先级应用的空闲时间。</li></ul>
<p><strong>新增机制的必要性由场景中的剩余约束引出。</strong> 论文先说明想改变谁的优先级，再说明现有路径分配为什么不够，最后解释 TS 改变了哪一项结果。</p>
</div>
<div class="atp-step atp-step-Reflect">
<p>论文实验部分的解释和场景构造是合理的，也是我缺乏的，值得学习。</p>
<p>论文的实验部分看起来更像仿真和模拟实验，并不一定在真实场景下立得住。</p>
</div>
<div class="atp-step">
<p>这里需要区分证据层次：论文包含硬件测试床上的 collective 基准、训练 trace 驱动的工作负载，以及大规模流级仿真。Fig.9 支持所构造负载和策略下的比较；真实多租户云中的复杂部署仍需要更多验证。</p>
</div>
</div>
</aside>
</div>

## Fig.10：把策略切换放回时间轴

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![租户依次到达、启用 PFA 与 TS 时的归一化训练吞吐](figures/10-dynamic-policy.png "Fig.10：相对 FFA 归一化的训练吞吐 · PDF p.10 / 论文 p.688")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">（理解批注）</span>Fig.10 类似于给出了一个多租户调控的带宽分配案例。</p>
</div>
<div class="atp-step">
<p>横轴是时间，纵轴是各作业相对 FFA 归一化的<strong>训练吞吐</strong>。几条曲线把资源共享与策略切换对应起来：</p>
<ul><li>开始时只有 A 占用集群；<strong>t₁</strong> 时 B 加入，A 的吞吐随共享资源减少而下降。</li><li><strong>t₂</strong> 时 C 加入，三个租户按 FFA 共享网络。</li><li><strong>t₃</strong> 时启用 PFA，优先照顾 A，A 的吞吐回升。</li><li><strong>t₄</strong> 时进一步用 TS 区分 B 与 C，B 的吞吐上升，C 的吞吐下降。</li></ul>
<p>Fig.9 给出各策略下的完成时间，Fig.10 则展示同一组租户在到达与策略变化时怎样重新获得资源。</p>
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
