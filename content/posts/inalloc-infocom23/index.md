---
title: INAlloc：交换机内存共享与在线重分配
date: 2026-11-13
series: Paper Reading
slug: inalloc-infocom23
description: 拆解 INFOCOM 2023 INAlloc 如何把可编程交换机稀缺的 ~10 MB 聚合内存纳入多任务训练调度，并通过报文序号实现不停机的在线重分配。
author: Kugai Chen
language: zh-CN
related: atp-nsdi21-critical-reading, crux-sigcomm24
---

<div class="atp-reading inalloc-reading" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">在网聚合（INA）把分布式训练的梯度累加下推到交换机内部，大幅减少流向参数服务器（PS）的网络流量；但可编程交换机（如 Tofino）片上 SRAM 通常只有约 <strong>10 MB</strong>，多任务并发时极易捉襟见肘。IEEE INFOCOM 2023 的 <strong>INAlloc</strong> 把交换机内存当作一等公民纳入集群调度——提供类似 <code>malloc/free</code> 的显式内存段管理，并<strong>借助报文序号与 ACK 往返，在不中断训练的前提下协调所有 Worker 在同一边界在线切换寻址</strong>。本文依次拆解其问题切入、一致性更新协议、重传处理、调度启发式及与 ATP 的定位差异。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">Enabling Switch Memory Management for Distributed Training with In-Network Aggregation</em>
  <span>Bohan Zhao 等 · <strong class="atp-paper-venue">IEEE INFOCOM 2023</strong></span>
  <span class="atp-biblio-links"><a href="https://ieeexplore.ieee.org/document/10228956/" target="_blank" rel="noreferrer">原论文 ↗</a></span>
</div>
<details class="reading-primer">
<summary>30 秒术语速查（非在网聚合读者可展开）</summary>
<ul>
<li><strong>INA / INC（在网聚合 / 在网计算）</strong>：由可编程交换机在转发途中把多个 Worker 发出的同编号梯度包就地相加，只向参数服务器（<strong>PS</strong>）送出一份汇总结果。</li>
<li><strong>SN（Sequence Number）与 Aggregator</strong>：每个梯度块的报文序号；交换机流水线各级同索引寄存器合称一个聚合槽（aggregator）。</li>
<li><strong>DA / BE / EDF / DMR</strong>：截止时间敏感作业（<em>Deadline-Aware</em>）、尽力而为作业（<em>Best-Effort</em>）、最早截止时间优先调度（<em>Earliest Deadline First</em>）与截止时间违约率（<em>Deadline Miss Ratio</em>）。</li>
<li><strong>CRS / ATP-TO / SilentINA</strong>：跨机架调度启发式（<em>Cross-Rack Scheduling</em>）；对照基线分别为“靠超时恢复的 ATP 重分配（ATP-TO）”和“静态不重分配的在网聚合调度（SilentINA）”。</li>
</ul>
</details>
</div>

<div class="atp-toolbar">
  <div class="atp-view-btns">
    <button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
    <button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
  </div>
</div>

## 引言：为什么在网聚合需要显式内存管理？

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![INA 与交换机内存](figures/04-intro-memory-gap.png "INA 与交换机内存 · p.1")

</div>
<div class="atp-source-card">

![INAlloc 的两项功能](figures/05-intro-two-features.png "INAlloc 的两项功能 · p.1")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在网聚合（INA）能显著加速分布式训练，但可编程交换机 ASIC（如 Tofino）的片上存储极其稀缺，通常仅有 <strong>~10 MB</strong>。当多个训练作业同时在线、新作业不断到达又退出时，如何动态切分、扩缩和回收这块“寸土寸金”的聚合内存，是前序系统尚未彻底解决的瓶颈。</p>
</div>
<div class="atp-step">
<p><strong>INAlloc 的两项核心能力分别回答“怎样管理”与“如何分配”</strong>：</p>
<ol>
<li><strong>显式内存管理机制（Memory Management）</strong>：提供类似 <code>malloc</code> / <code>free</code> 的控制接口，在交换机与主机端协同落实内存段的分配、在线调整与回收；</li>
<li><strong>作业—资源建模（Job-Resource Modeling）</strong>：把交换机内存大小量化纳入作业完成时间（JCT）预测模型，供调度器决定该给每个任务分多少聚合内存。</li>
</ol>
</div>
</div>
</aside>
</div>

## 在线重分配的两个核心挑战

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![一致性与不中断传输](figures/06-two-challenges.png "一致性与不中断传输 · p.3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>挑战 C1（寻址一致性）：同一序号的梯度必须落到同一聚合槽。</strong> 分布式训练中各 Worker 发送进度不同，如果大家在不同报文序号上各自切换到新内存段，同一个 <code>SN</code> 的梯度就会散落到新旧两处寄存器——两边永远收不齐，传输卡死，旧槽位也无法安全回收。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><strong>挑战 C2（零停机开销）：协调更新时，梯度仍须持续传输。</strong> Worker 达成一致和重算新寻址表都需要时间。论文先在 §IV-B 解决一致性切换边界，再在 §IV-C 让更新信号搭便车随梯度包和 ACK 传递，把寻址预计算与正常梯度传输完全重叠。</p>
</div>
</div>
</aside>
</div>

## 寻址映射与哈希冲突处理

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![交换机内存寻址](figures/07-addressing.png "交换机内存寻址 · p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>先统一聚合器，再确定报文落在哪一个槽位。</strong> INAlloc 将交换机流水线各级相同索引的寄存器打包为一个逻辑 <code>aggregator</code>，用起始位置 <code>Loc</code> 和长度 <code>Size</code> 描述一段连续聚合内存。</p>
<p>公式 (1) 根据报文序号 <code>SN</code>、<code>JobID</code> 与 <code>Size</code> 算出段内槽位索引。唯一硬约束是：<strong>同一作业中相同 SN 的所有 Worker 报文，必须算出完全相同的槽位。</strong></p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![碰撞、回退与预计算](figures/08-collision-start.png "碰撞、回退与预计算 · p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>发生哈希碰撞时，后到的报文回退到 PS。</strong> 作业内部或作业之间都可能撞槽；已有方案通常采用被动反应式修正：发生回退 → PS 事后察觉碰撞 → 再为该序号重挑索引。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![主机计算并写入包头](figures/09-collision-continued.png "主机计算并写入包头 · p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>INAlloc 把可预测的作业内冲突提前在端侧化解。</strong> 主机提前预计算无冲突索引并将 <code>AgtrIdx</code> 直接写进包头，一举两得：</p>
<ul>
<li>端侧算力灵活，可预先规避作业内自撞；</li>
<li>省下了交换机片上做哈希计算消耗的珍贵流水线资源。</li>
</ul>
<p>注意这消除的是作业内自撞；当多个作业共用同一个共享段时，作业间的槽位竞争仍通过回退机制兜底。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![隔离段与共享段 · Fig. 4–5](figures/01-memory-linkage.png "隔离段与共享段 · Fig. 4–5 · p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>独占段与共享段对应两种隔离/复用模式。</strong> Fig. 4 中各作业独占互不重叠的内存段，彻底无干扰；Fig. 5 允许多个作业链接到同一段，在时间上分时复用聚合槽位——提高了有限内存的利用率，代价是引入作业间槽位竞争。</p>
</div>
</div>
</aside>
</div>

## 状态与包头扩展

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![一致性更新协议的数据结构](figures/10-update-state.png "一致性更新协议的数据结构 · p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong><code>Version</code> 标识寻址映射版本，<code>ReallocSN</code> 锚定统一切换序号。</strong> 每次内存重分配版本号递增，包头新增 <code>Version</code>、<code>Loc</code>、<code>Size</code> 三个字段；端侧维护 <code>SN → Version</code> 记录，确保日后丢包重传时仍能精确找回首发所用的旧映射。收到新版本后 Worker 可提前预计算新寻址，但真正生效必须对齐到同一个未来序号 <code>ReallocSN</code>。</p>
</div>
</div>
</aside>
</div>

## 单机架与跨机架一致性重分配协议

### Fig. 6 · 单机架的切换边界协商

<div class="atp-spread inalloc-protocol">
<div class="atp-source">
<div class="atp-source-card">

![单机架一致性更新 · Fig. 6](figures/02-single-rack.png "单机架一致性更新 · Fig. 6 · p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>通知沿正常“梯度包 → PS → ACK”闭环搭便车完成，无需停机：</strong></p>
<ol>
<li>控制面先向 ToR 交换机下发新段规则；交换机在转发该作业的梯度包时，顺手把新的 <code>Version</code>、<code>Loc</code>、<code>Size</code> 写入包头送往参数服务器（PS）；</li>
<li>PS 检查到 <code>pkt.Version &gt; host.Version</code> 时更新本地版本，记录首个触发通知的最小序号 <code>SignalSN</code>，并以 <code>ReallocSN = SignalSN + max_wnd_size</code> 划定未来的统一切换边界，同时按新版本准备好回退所需的寻址表；</li>
<li>PS 将最新的 <code>Version</code>、<code>Loc</code>、<code>Size</code> 与边界信息随正常 <strong>ACK</strong> 广播回所有 Worker（单机架下 ToR 原样转发 ACK）。</li>
</ol>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><strong>真正的寻址切换发生在 Worker 发送端。</strong> 对所有首次发送的报文，<code>SN &lt; ReallocSN</code> 一律沿用旧段映射，<code>SN ≥ ReallocSN</code> 统一启用新段映射。<code>max_wnd_size</code> 的缓冲窗口恰好为 ACK 传播与 Worker 预计算留出充裕时间，实现零中断切换。</p>
</div>
</div>
</aside>
</div>

### Fig. 7 · 跨机架的分层更新：如何避免不同叶交换机互相覆盖？

<div class="atp-spread inalloc-protocol">
<div class="atp-source">
<div class="atp-source-card">

![跨机架一致性更新 · Fig. 7](figures/03-cross-rack.png "跨机架一致性更新 · Fig. 7 · p.4")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">常见疑问</span>跨机架两级聚合下，不同机架的叶交换机（如 R1、R2 对应的 ToR）可能各自执行不同的内存重分配方案；当它们的梯度向上汇聚到根交换机时，包头字段有限，岂不会互相覆盖导致信息丢失？</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><strong>INAlloc 的巧思在于把“根段”和“叶段”拆到上行与下行两条路径分头传递（Fig. 7）：</strong></p>
<ul>
<li><strong>步骤 A（规则安装顺序）</strong>：控制面<strong>先</strong>在各叶交换机安装匹配下行 ACK 的规则，<strong>再</strong>在根交换机安装匹配上行梯度包的规则，避免时序竞争；</li>
<li><strong>步骤 B（ACK 返程补写叶段信息）</strong>：上行梯度包只负责把<strong>根段</strong>新信息带到 PS；等 PS 发出携带根段信息的 ACK 返程经过各机架叶交换机时，再由 R1、R2 各自的叶交换机把<strong>本机架专属的新叶段信息</strong>补写进 ACK（图中以 R1 的 B 路径为例）。</li>
</ul>
<p>这样不同机架既能共享同一份根段切换边界，又各自拿到互不干扰的本地叶段配置，Worker 收到 ACK 后同步更新两级寻址。</p>
</div>
</div>
</aside>
</div>

## 丢包与重传：用 Resend 标志护住切换边界

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![丢包、重传与寻址一致性](figures/11-packet-loss.png "丢包、重传与寻址一致性 · p.5")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>旧报文重传绝不能重新参与切换点协商。</strong> 设想 <code>SignalSN − 1</code> 的 ACK 丢失引发 Worker 重传——如果 PS 把这个迟到的重传包误当成新的边界提议，就会把 <code>ReallocSN</code> 提前一个序号，而其他 Worker 可能早已按旧映射发出该序号，直接破坏一致性。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><strong>双保险机制：</strong>① 包头增加 <code>Resend</code> 标志位，所有重传报文一律不参与 <code>SignalSN / ReallocSN</code> 协商；② 发送端查本地 <code>SN → Version</code> 表，确保重传报文依然精准回到首发时的原始槽位。</p>
</div>
</div>
</aside>
</div>

## 调度策略与实验评估

### 混合工作负载的三条调度原则

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![混合工作负载调度的三条原则](figures/12-hybrid-scheduling.png "混合工作负载调度的三条原则 · p.6")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<ol>
<li>在 <strong>EDF（最早截止时间优先）</strong>基础上引入交换机内存管理与 JCT 模型，为能够按时完成的 <code>DA</code>（deadline-aware）作业精确分配所需聚合内存；</li>
<li>对即便给满全部资源也注定超时的 DA 作业提前终止并回收内存，避免浪费；</li>
<li>把剩余交换机内存交由 <code>BE</code>（best-effort）作业共享，榨干硬件利用率。</li>
</ol>
<p>底层的作业—资源模型依据通信带宽与 RTT 推算在途梯度所需槽位数，再结合计算与通信时间估算 JCT，把原则落成具体分配量。</p>
</div>
</div>
</aside>
</div>

### 跨机架拥塞启发式（CRS）

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![超售网络的跨机架调度启发式](figures/13-cross-rack-heuristic.png "超售网络的跨机架调度启发式 · p.7")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>当超售网络发生跨机架链路拥塞时，跨机架作业因为通信更慢，会长期霸占碎片化的跨机架 GPU 与交换机内存，连累后续作业也被迫跨机架放置。因此 <strong>CRS（Cross-Rack Scheduling）</strong>启发式将跨机架作业提升为类 DA 优先级——按估算剩余 JCT 设定时限并预留资源，让它们尽早完工撤场、恢复机架内局部性。</p>
</div>
</div>
</aside>
</div>

### 实验设置与评价口径

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![评价指标](figures/16-metrics.png "评价指标 · p.7")

</div>
<div class="atp-source-card">

![实验配置](figures/14-testbed.png "实验配置 · p.7")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>数据面实机实验（1 台 32×100G Tofino + 5 台双 2080 Ti 服务器）</strong>：用训练吞吐（images/s）检验在线重分配是否拖慢训练，对照“静态不重分配的 ATP”以及“靠超时粗暴恢复的 ATP-TO”。</p>
</div>
</div>
</aside>
</div>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![离散模拟](figures/15-simulator.png "离散模拟 · p.7")

</div>
<div class="atp-source-card">

![工作负载](figures/17-workloads.png "工作负载 · p.7")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>大规模流级仿真（16 机架 × 16 主机 × 4 GPU，10 MB 交换机内存）</strong>：结合真实实机测得的 VGG16 / VGG19 / AlexNet / ResNet50 迭代特征与微软训练轨迹（随机 50% 作业设为 DA，截止时间按 <code>(1 + z)λⱼ</code> 生成），以平均 <strong>JCT</strong> 与截止时间违约率 <strong>DMR</strong> 对照 <code>SilentINA</code>，并消融 <code>CRS</code> 的收益。</p>
</div>
</div>
</aside>
</div>

## 总结：INAlloc 与 ATP 的设计分工对比

<p>整体来看，INAlloc 在数据面通过搭便车协调 <code>ReallocSN</code>，基本消除了在线重分配相对静态 ATP 的吞吐骤降（显著优于靠超时回退的 ATP-TO）；在控制面通过将稀缺交换机内存纳入 EDF 调度与 CRS 启发式，相比不感知内存动态分配的 SilentINA 明显压低了平均 JCT 与 DA 作业违约率。</p>

<p>如果你读过本站的 <a href="../atp-nsdi21-critical-reading/">ATP（NSDI 2021）精读</a>，可以直观对比两者的架构取舍：</p>

| 对比维度 | ATP（NSDI 2021） | INAlloc（INFOCOM 2023） |
|---|---|---|
| **资源分配范式** | 去中心化、动态抢占（best-effort），不依赖集中控制面 | 控制面显式 <code>malloc / free</code> 内存段分配 + JCT 建模调度 |
| **多租户隔离与 QoS** | 靠碰撞自动回退主机，难以按截止时间或优先级精确保障 | 支持独占段隔离与共享段复用，可服务 DA / BE 混合 SLA |
| **在线调整难点** | 无需显式切段，靠软状态自然淘汰 | 核心难点在于多 Worker 一致性切换边界（<code>Version + ReallocSN + Resend</code>） |

</div>
