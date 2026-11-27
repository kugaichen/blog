---
title: MCCS：从通信库到多租户集合通信服务
date: 2026-04-15
series: Paper Reading
slug: mccs-sigcomm24
description: 拆解 SIGCOMM 2024 MCCS 如何把多租户云中的集合通信从应用内通信库升级为云侧托管服务，并剖析其问题、机制与递进式实验写法。
author: Kugai Chen
language: zh-CN
related: crux-sigcomm24, atp-nsdi21-critical-reading
---

<div class="atp-reading inalloc-reading" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">在多机多卡的分布式 AI 训练中，GPU 之间需要频繁通过集合通信（如 AllReduce）同步梯度。主流做法是让每个租户在应用内自带通信库（如 NCCL），但租户既看不到云商的真实物理拓扑，也不知道邻居租户正在抢占哪条链路，往往选错通信环路或撞上同一条拥塞路径。SIGCOMM 2024 的 <strong>MCCS</strong> 提出把集合通信从“租户私有的库”升级为“云商统一托管的服务”，把拓扑感知、运行时重配置、QoS 与路径工程统一起来。本文兼顾技术脉络与写作视角，拆解它如何讲通服务化动机并用递进式实验证明收益。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">MCCS: A Service-based Approach to Collective Communication for Multi-Tenant Cloud</em>
  <span>Yongji Wu 等 · <strong class="atp-paper-venue">ACM SIGCOMM 2024</strong></span>
  <span class="atp-biblio-links"><a href="https://doi.org/10.1145/3651890.3672252" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/2028048766989612000" target="_blank" rel="noreferrer">原知乎笔记 ↗</a></span>
</div>
<details class="reading-primer">
<summary>30 秒术语速查（非多租户云网络读者可展开）</summary>
<ul>
<li><strong>Shim（垫片层）</strong>：替换租户原有通信库（如 NCCL）接口的轻量代理库，应用无需改代码即可把通信请求转交给云侧 MCCS 服务。</li>
<li><strong>OR（Optimal Ring）</strong>：按真实物理机架拓扑排布的通信环顺序，避免数据反复跨机架绕路。</li>
<li><strong>FFA / PFA / TS</strong>：依次为 <em>Fair Flow Assignment</em>（公平流路径分配）、<em>Priority Flow Assignment</em>（优先级专属路径分配）和 <em>Time-window Scheduling</em>（无富余路径时的时间窗口细粒度调度）。</li>
<li><strong>ECMP / JCT</strong>：ECMP 是默认哈希多路径路由；JCT 是作业完成时间（越低越好）。</li>
</ul>
</details>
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
<div class="atp-step">
<p><span class="atp-tag">1 · 问题缺口（GAP）</span>租户侧通信库既看不到云底层的完整物理拓扑，也感知不到其他租户的实时负载；初始化时定死的环路策略无法跟随共享网络状态动态变化，且即便开启多条连接，ECMP 仍可能把它们哈希撞到同一条物理链路上。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><span class="atp-tag">2 · 核心思路</span><strong>保留应用熟悉的 collective 抽象，把底层实现与路径控制交给云侧托管服务。</strong> 租户应用只通过轻量 <code>shim</code> 发起调用，由掌握全局视野的云侧统一决策。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><span class="atp-tag">3 · 三大服务化收益</span></p>
<ul>
<li>云商可随时升级或定制底层集合通信实现，租户应用零修改；</li>
<li>可在 collective 操作层面施加细粒度 QoS 与租户隔离；</li>
<li>充分利用底层拓扑与拥塞信息做全局优化，同时无需向租户暴露基础设施私有信息。</li>
</ul>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><span class="atp-tag">4 · 核心挑战与量化证据</span>服务与租户进程解耦后，接口兼容、跨进程内存/同步以及动态跨层策略成为核心设计难点。评估中，MCCS 在测试床上带来最高 <strong>2.4×</strong> 算法带宽提升，在大规模仿真中带来约 <strong>3.4×</strong> AllReduce 加速。</p>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：MCCS 引言的推进极其流畅——按“背景 → GAP → 两句话点明核心工作 → 三点卖点 → 核心挑战 → 分层证据”六拍走完，把“为什么必须做成服务而非改通信库”的必要性立得非常稳。</p>
</div>
</div>
</aside>
</div>

## 背景数据：通信占比与跨机架 Ring 顺序

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![不同产品组的训练耗时分解：Idle、Memcpy、Compute 与 Comm](figures/11-training-time-breakdown.png "Fig.2：训练耗时分解 · PDF p.2 / 论文 p.680")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>Fig. 2 将四个真实产品组的训练时间拆解为 GPU idle、CPU–GPU memcpy、compute 与 communication。注意论文统计的是 <strong>exposed（未被计算重叠隐藏）的通信耗时</strong>——条形图中显著的通信占比，直接证明了优化集合通信能转化为真实训练加速。</p>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：在背景段用一张真实生产集群的耗时分解柱状图定锚“通信确实是大头”，比空泛引用“通信很重要”更有说服力。</p>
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
<div class="atp-step">
<p>在环状集合通信（ring-based collective）中，节点排列顺序会直接决定跨机架流量规模。论文用 <strong>cross-rack ratio</strong> 量化这一损耗：<code>当前 ring 的跨机架流数 ÷ 最优 ring（OR）的跨机架流数</code>。</p>
<p>随着作业规模扩大，租户盲选环顺序带来的跨机架开销水涨船高；再加上 ECMP 哈希冲突，流进一步挤在同一条链路上。前者引出最优环配置（<code>OR</code>），后者引出显式公平路径分配（<code>FFA</code>）。</p>
</div>
</div>
</aside>
</div>

## 架构与接口设计：从服务总览到两大跨进程挑战

<p>整体上，MCCS 由三部分协同运作：跑在租户进程内的轻量 <code>shim</code> 库（保持与 NCCL 一致的 API）、每台物理机上的 <strong>MCCS 守护进程（Daemon）</strong>（统一接管 GPU 显存上的实际集合通信执行），以及掌握全网拓扑与负载的<strong>云侧集中控制器</strong>（负责计算 OR 环路、分配网络路径与动态切换 QoS 策略）。</p>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Collective Interface 从目标和 NCCL 语义引出内存与同步挑战](figures/03-interface-challenges.png "§4.1 Collective Interface · PDF p.4 / 论文 p.682")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><span class="atp-tag">设计目标与 NCCL 语义</span>为了让现有训练框架平滑迁移，MCCS 接口必须尽量贴近 NCCL，并严格保留计算与通信的顺序依赖——在 NCCL 中，这种依赖靠 <code>CUDA stream</code> 保证（同一条 stream 内的算子与通信严格按入队顺序执行）。</p>
</div>
<div class="atp-arrow" aria-hidden="true">↓</div>
<div class="atp-step">
<p><span class="atp-tag">服务化引出的两大挑战</span>一旦把通信执行剥离到独立的云侧进程，原本进程内天然成立的前提瞬间失效：</p>
<ul>
<li><strong>内存隔离（Memory）</strong>：GPU 显存默认按进程隔离，独立守护进程如何安全读写租户的 GPU buffer？</li>
<li><strong>执行同步（Synchronization）</strong>：<code>CUDA stream</code> 属于单个进程，服务与应用分离后如何保住原有的计算–通信依赖顺序？</li>
</ul>
<p>§4.1 随后分别用<strong>跨进程显存 handle（IPC）</strong>共享服务托管的 GPU buffer，并用<strong>跨进程 CUDA event</strong> 桥接应用计算流与服务通信流之间的等待关系。</p>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：§4.1 开头先定接口目标、再剖析 NCCL 语义、最后顺势抛出两个锋利的设问（Memory / Sync），引导感极强；美中不足的是论文后文对实现细节的配图偏少，纯文字描述略抽象。</p>
</div>
</div>
</aside>
</div>

## 硬件测试床验证：吞吐、公平与三级 QoS 递进

### Fig. 8：整体带宽利用率与多租户公平份额

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![四种多应用设置下的总 bus bandwidth 与各应用占比](figures/06-multi-application-bandwidth.png "Fig.8：128 MB AllReduce，Bus BW · PDF p.9 / 论文 p.687")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在 4 节点、8 GPU 测试床上，Fig. 8 对比了四种多应用混跑场景下的 <strong>128 MB AllReduce</strong> 总线带宽（堆叠柱高度为总聚合带宽，各颜色段为各租户所得份额，误差条为 95% 区间）：</p>
<ul>
<li><code>NCCL → NCCL (OR)</code>：剥离出最优环配置（OR）的增益；</li>
<li><code>MCCS (-FFA) → MCCS</code>：在服务架构上叠加显式公平流分配（FFA）的增益。</li>
</ul>
<p>在 Setup 3 中租户 A 占用的 GPU/NIC 数为 B、C 的两倍，MCCS 精准兑现了接近 <code>2 : 1 : 1</code> 的公平比例，同时把总带宽推到最高。</p>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：用堆叠柱状图把“全局利用率（总高度）”和“多租户公平性（颜色占比）”合在一张图里呈现，一图双证，非常适合多租户系统论文借鉴。</p>
</div>
</div>
</aside>
</div>

### Fig. 9：从公平（FFA）到优先级（PFA），再到时间窗口调度（PFA+TS）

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
<div class="atp-step">
<p>本组实验用真实训练 trace 驱动（A 为 4 卡 VGG，B、C 各为 2 卡 GPT），纵轴是相对 FFA 归一化的 JCT（<strong>越低越好</strong>），策略按场景约束层层递进：</p>
<ul>
<li><strong>FFA（公平）</strong>：各租户均分路径与带宽，归一化基准为 1；</li>
<li><strong>PFA（优先级路径）</strong>：管理员要求 A 优先于 B、C，于是把两条跨机架路径之一专留给 A，B 与 C 共享另一条，A 的 JCT 显著缩短；</li>
<li><strong>PFA + TS（细粒度时间窗口）</strong>：管理员进一步要求在保障 A 的前提下让 B 优先于 C，但此时已没有多余物理路径可独分给 B，因此引入时间窗口调度（TS），让低优先级流量见缝插针利用高优先级流量的空闲窗口。</li>
</ul>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">证据层次审视</span>这种由“剩余物理约束”自然引出下一级机制的场景构造极具说服力。同时需要注意区分论文的三层证据：硬件测试床微基准、trace 驱动负载（Fig. 9）与流级仿真（§6.5）——Fig. 9 扎实支撑了策略递进逻辑，但真实超大规模多租户云下的长尾干扰仍需更多生产验证。</p>
</div>
</div>
</aside>
</div>

### Fig. 10：把动态到达与策略切换放回时间轴

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![租户依次到达、启用 PFA 与 TS 时的归一化训练吞吐](figures/10-dynamic-policy.png "Fig.10：相对 FFA 归一化的训练吞吐 · PDF p.10 / 论文 p.688")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>Fig. 10 把同一组租户放到实时时间轴上，直观展示 MCCS 运行时热切换策略的响应能力：</p>
<ul>
<li>初始仅 A 运行；<code>t₁</code> 时 B 加入、<code>t₂</code> 时 C 加入，三者按 FFA 共享网络；</li>
<li><code>t₃</code> 时管理员在线启用 <strong>PFA</strong>，A 的训练吞吐立刻回升；</li>
<li><code>t₄</code> 时叠加 <strong>TS</strong> 区分 B 与 C，B 的吞吐随即爬升而 C 相应让渡带宽。</li>
</ul>
<p>Fig. 9 证明了结果（JCT 缩短），Fig. 10 则证明了过程（不停机实时生效）。</p>
</div>
</div>
</aside>
</div>

## 规模化仿真配置：768 GPU 集群的实验边界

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
<div class="atp-step">
<p>为了验证大集群扩展性，§6.5 在流级模拟器中搭建了 <strong>768 GPU</strong> 拓扑（16 spine × 24 leaf 全连接，每 leaf 下 4 主机 × 8 GPU/8 NIC，200 Gbps 链路，超售比 2），对比 <code>random ring</code>、<code>OR</code> 与 <code>OR + FFA</code> 三组方案。</p>
<ul>
<li><strong>任务负载</strong>：50 个 ResNet-50 作业（100 MB），等概率占 16 或 32 卡，按泊松到达（λ = 200 ms），对比随机放置与紧凑放置（compact placement），每组重复 5 次报告 AllReduce 平均加速比。</li>
</ul>
</div>
<div class="atp-step atp-step-Writing">
<p><strong>写作旁批</strong>：环配置与路径工程的收益高度依赖作业放置方式（是否跨机架）和网络多路径富余度。把仿真拓扑、超售比、放置策略与到达分布逐条交代清楚，读者的信任度才会建立在可复现的边界上。</p>
</div>
</div>
</aside>
</div>

## 总结

<p>MCCS 的核心价值在于把多租户云中的集合通信从“租户各自盲跑的通信库”升级为“云侧掌握全局拓扑的托管服务”，并通过跨进程显存 handle 与 CUDA event 保持与 NCCL 的平滑兼容。在写作与论证上，它从真实生产耗时分解切入，再按 <code>OR → FFA → PFA → PFA+TS</code> 层层叠加场景约束，把每个机制的必要性交代得滴水不漏。如果你希望进一步了解在集群层面如何用 GPU Intensity 量化调度优先级，可以对照阅读同届 SIGCOMM 2024 的 <a href="../crux-sigcomm24/">Crux 精读</a>。</p>

</div>
