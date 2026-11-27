---
title: 读 Trio：可编程路由器芯片的机制、定时卸载与论文写法
date: 2026-06-22
series: Paper Reading
slug: trio-sigcomm22
description: 对比 PISA 流水线与 Juniper Trio 多线程 PPE 架构，拆解 SIGCOMM 2022 Trio 的聚合 workflow、片上 REF 定时扫描机制与实现类顶会写法。
author: Kugai Chen
language: zh-CN
related: atp-nsdi21-critical-reading, hardware-domain-specific-design-2022-2026
---

<div class="atp-reading inalloc-reading trio-reading atp-wide-mode" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">提起可编程网络芯片，大家最先想到的是 Tofino 这类按固定流水线运行的 <strong>PISA（协议无关交换架构）</strong>——它吞吐极高，却不擅长循环、变长负载与主动定时任务。SIGCOMM 2022 的这篇论文系统介绍了 Juniper 商用的 <strong>Trio 芯片组</strong>：它采用多线程 <em>run-to-completion</em>（PPE）架构，原生支持任意微码循环与定时器线程。本文从“系统与硬件设计”和“实现类论文写法”两条线索，拆解 Trio 的微码聚合路径、片上 <code>REF</code> 超时扫描机制以及清晰的实验编排。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">Using Trio – Juniper Networks’ Programmable Chipset – for Emerging In-Network Applications</em>
  <span>Mingran Yang 等 · <strong class="atp-paper-venue">ACM SIGCOMM 2022</strong></span>
  <span class="atp-biblio-links"><a href="https://doi.org/10.1145/3544216.3544262" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/2052493996505706877" target="_blank" rel="noreferrer">知乎原文 ↗</a></span>
</div>
<details class="reading-primer">
<summary>1 分钟认识 Trio 与核心缩写（非路由器硬件读者可展开）</summary>
<ul>
<li><strong>PISA（如 Tofino）vs Trio（PPE）</strong>：PISA 是固定级数的数据包驱动流水线；Trio 的 <strong>PFE（包转发引擎）</strong>内含大量运行 Microcode 的多线程处理核（<strong>PPE</strong>），既能循环处理长载荷，又能由片上定时器主动唤醒。</li>
<li><strong>LMEM / DMEM / PMEM</strong>：Trio 的三级内存层次——<code>LMEM</code> 是线程本地高速内存（放包头与正在运算的切片），<code>DMEM</code> 存跨包共享数据结构（如聚合缓冲区），<code>PMEM</code> 存完整报文体。</li>
<li><strong>Straggler（慢节点）与 Recirculation（环回）</strong>：分布式训练中某台机器掉队会拖慢全组聚合；PISA 流水线单趟算不完时往往需要把包重新环回流水线，导致带宽折半。</li>
</ul>
</details>
</div>

<div class="atp-toolbar">
  <div class="atp-view-btns">
    <button type="button" class="atp-view-btn" data-view="split" aria-pressed="false">图文对照</button>
    <button type="button" class="atp-view-btn active" data-view="wide" aria-pressed="true">上下阅读</button>
  </div>
</div>

## 引言：先立全文路线，再亮硬件平台

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![全文路线与实验配置 · p.634](figures/01-introduction.png "全文路线与实验配置 · p.634")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>全文路线在引言阶段便一清二楚：<strong>硬件架构与内存层次（§2）→ Microcode 编程模型（§3）→ 两个典型用例（§4 在网聚合 + §5 慢节点缓解）→ 实机评估（§6）</strong>。</p>
<p>紧接着作者直接摊出硬件平台：Juniper MX480 路由器、Tofino 基线交换机、6 台 GPU 服务器以及 3 个代表性训练模型，让读者一开始就清楚系统的真实落地边界。</p>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：对于偏向平台与硬件实现的论文，在引言阶段就简明交代实机硬件配置与核心用例，比把实验平台藏到第 6 章更能建立扎实感。</p>
</div>
</div>
</aside>
</div>

## 用 Use Case 自然带入应用场景背景

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Use case 1 的引入 · p.639](figures/02-use-case-background.png "Use case 1 的引入 · p.639")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>引言聚焦于平台动机及与 PISA 的架构对比，而具体应用场景的背景（如数据并行训练、AllReduce 通信压力及已有在网聚合工作）则放在 §4 用例开头按需引入（§8 再单列全篇的 Related Work）。</p>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：对于通用硬件平台类论文，如果把所有潜在应用的背景都堆在第 2 章，会冲淡架构主线。把领域动机留给引言、把各应用背景挂到对应 Use Case 开头，整体节奏更紧凑。</p>
</div>
</div>
</aside>
</div>

## Workflow：一图画透微码执行路径与内存层次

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
<div class="atp-step">
<p><strong>查记录 → 两阶段聚合 → 判满退出 → 写回转发。</strong> Fig. 10 把控制分支、循环和三级内存访存整合在同一张路径图里：</p>
<ul>
<li><strong>查表建项</strong>：每个聚合包由独立线程处理，先提取 <code>job_id</code> 和 <code>block_id</code>；若对应 block record 不存在，先核对 job record 合法再分配记录与聚合缓冲区。</li>
<li><strong>Head + Tail 循环聚合</strong>：报文前 192 B（head）已自动载入高速 <code>LMEM</code> 直接参与累加；剩余 tail 部分则以 <strong>64 B（16 个 32-bit 梯度）</strong>为步长循环读入 <code>LMEM</code> 完成逐块聚合——这是传统固定级数 PISA 流水线很难优雅表达的。</li>
<li><strong>完成与释放</strong>：集齐全部 worker 梯度后，将结果从 <code>DMEM</code> 聚合区写回 <code>PMEM</code> 报文体，释放 block record 并进入转发。</li>
</ul>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：在架构图之后紧跟一张包含“查表、搬运、循环、退出条件”的 Workflow 流程图，能起到极好的承上启下作用，方便读者逐分支核对微码实现。</p>
</div>
</div>
</aside>
</div>

## 架构启示：为什么 PISA 难做超时检测，而 Trio 可以在片上完成？

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Trio to the rescue · p.641](figures/06-timer-motivation.png "Trio to the rescue · p.641")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在网聚合一旦遇到慢节点（straggler）掉队，交换机必须能主动感知“等太久了”，并超时释放或上报部分聚合结果。</p>
<p>传统 PISA 流水线（如 Tofino）本质上是<strong>纯数据包驱动</strong>的——没有新包经过流水线，寄存器里的陈旧状态就无法主动苏醒；因此 P4 实现这类 <code>timer-based operations</code> 时，往往不得不借助外部控制平面 CPU 轮询协调，带来高开销与控制面延迟。</p>
<p>Trio 的架构差异在于支持<strong>片上定时器直接触发 PPE 的 Microcode 线程</strong>：无需等待新报文到达，也不必绕道控制平面，硬件自身即可周期性巡检状态并主动发包通知主机。</p>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">架构设计启示</span>凡涉及<strong>超时清理、状态老化、慢节点检测或周期性心跳</strong>的在网卸载功能，纯报文驱动流水线都存在天然短板。在设计新型交换/网卡卸载硬件时，引入极轻量的片上定时触发器或软硬协同扫描引擎，往往能显著压缩控制面往返与尾延迟。</p>
</div>
</div>
</aside>
</div>

## REF 标记与周期扫描：极简的硬件超时机制

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![timer threads 与 Recently Referenced 标记 · p.641](figures/07-ref-timer.png "timer threads 与 Recently Referenced 标记 · p.641")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>为了避免在每条记录里维护复杂的高精度时间戳，Trio 用了一个类似操作系统时钟页面置换算法的极简标记——每条 hash record 上附带 1-bit 的 <strong>REF（Recently Referenced）标记</strong>：</p>
<ol>
<li>记录被创建或被正常报文查找命中时，硬件将 <code>REF</code> 置 <code>1</code>；</li>
<li>片上定时线程按固定周期巡检记录表：<strong>先检查 <code>REF</code>，若为 <code>1</code> 则将其清零</strong>；</li>
<li>如果下一次巡检到来时 <code>REF</code> 依然为 <code>0</code>，说明整个周期内没有任何访问，立刻判定该记录超时老化（aged out），随即触发部分聚合结果下发并向主机报告实际参与节点数。</li>
</ol>
</div>
</div>
</aside>
</div>

## Testbed 与 Setup：硬件拓扑与对比条件透明交代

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
<div class="atp-step">
<p><strong>先列硬件清单，再画物理与逻辑拓扑。</strong> 实验使用 6 台 A100 + 100 Gbps ConnectX-5 服务器；MX480 含两张线卡、每卡 3 个 PFE。Fig. 11(a) 展示实物机架，Fig. 11(b) 用实线标物理连接、虚线标分层聚合路径（3 台接 PFE₁、3 台接 PFE₂，经 PFE₄ 汇总）。</p>
<p>在对比基线 Tofino 上，6 台服务器全部接入同一条 pipeline——论文坦诚说明这是为了帮 SwitchML 避开跨 pipeline <code>recirculation</code> 开销，体现出极高的基线公平意识。</p>
</div>
</div>
</aside>
</div>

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
<div class="atp-step">
<p>两组 setup 先把软件栈统一对齐到 <strong>DPDK + PyTorch</strong>，再透明交代各自关键参数与取舍原因：</p>
<ul>
<li><strong>SwitchML</strong>：采用 SwitchML-256（pool size = 512），用满全部四条 pipeline 资源，并特意关闭会在慢节点期间引发伪重传的 1 ms 定时器；</li>
<li><strong>Trio-ML</strong>：默认每包 1024 梯度、窗口 4096 包；慢节点检测启用 100 个定时线程、超时阈值 10 ms。</li>
</ul>
<p>后续 §6.3 再逐项扫描每包梯度数与窗口大小，使“默认参数 → 选择理由 → 参数敏感性”前后完全咬合。</p>
</div>
</div>
</aside>
</div>

## 聚合性能：双轴曲线与单位梯度效率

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
<div class="atp-step">
<p>§6.3 在无慢节点条件下，用接入同一 PFE 的 4 台服务器做微基准（将窗口设为 1 以剥离并发干扰、测单线程真实聚合延迟，每次发 10,000 包重复 20 次）：</p>
<ul>
<li><strong>左轴（平均聚合延迟）</strong>：每包 64 个梯度时约 <code>30 μs</code>，扩到 1024 个梯度时约 <code>200 μs</code>；</li>
<li><strong>右轴（单位效率，gradient/μs）</strong>：在每包 512–1024 梯度时趋于饱和。</li>
</ul>
<p><strong>关键结论</strong>：每包梯度数放大 <strong>16×</strong>，总延迟仅增加约 <strong>6.6×</strong>，证明大包能显著摊薄单包查表与控制开销，单位梯度处理效率更高。</p>
</div>
</div>
</aside>
</div>

## 总结

<p>Trio 展示了 PISA 之外另一条高实用性的可编程网络芯片路线：借多线程 <em>run-to-completion</em> 架构与三级内存层次原生承接变长载荷循环聚合，再用 1-bit <code>REF</code> 标记加片上定时线程优雅解决纯报文驱动流水线最头疼的超时与慢节点问题。对于系统实现类论文，它在引言交代硬件边界、在 Use Case 按需引入背景、在 Evaluation 透明对齐基线参数的写法同样值得反复参考。更多关于在网聚合端网协议设计与可变形交换数据面的对比，可延伸阅读 <a href="../atp-nsdi21-critical-reading/">ATP 精读</a> 与 <a href="../hardware-domain-specific-design-2022-2026/">2022–2026 网络定制硬件设计逻辑整理</a>。</p>

</div>
