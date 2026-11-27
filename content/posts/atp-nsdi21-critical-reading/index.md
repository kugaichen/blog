---
title: 读 ATP：从多租户聚合，到一个完整的网络系统
date: 2026-10-13
series: Paper Reading
slug: atp-nsdi21-critical-reading
description: 基于正式 PDF 高清原文的逻辑链式精读笔记：拆解 NSDI 2021 ATP 如何提出多租户在网聚合问题、设计端网协同协议、突破可编程交换机硬件限制并开展严密消融实验。
author: Kugai Chen
language: zh-CN
related: inalloc-infocom23, trio-sigcomm22
---


<div class="atp-reading" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">在多台机器协同训练 AI 模型时，如果每台机器（Worker）都把梯度一股脑发给参数服务器（PS），中心网络很快就会堵死。<strong>在网聚合（INA）</strong>好比“各班先在班里汇总成绩，再把总分交给教务处”——让可编程交换机在转发途中直接把梯度加好。USENIX NSDI 2021 的 <strong>ATP</strong> 首次系统地回答了多租户共享集群下的在网聚合难题。本文沿着原文逻辑链，重点拆解它如何把<strong>交换机数据面与端侧协议栈的协同</strong>讲透，以及如何围绕系统设计组织严密的受控与消融实验。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">ATP: In-network Aggregation for Multi-tenant Learning</em>
  <span>ChonLam Lao 等 · <strong class="atp-paper-venue">USENIX NSDI 2021</strong></span>
  <span class="atp-biblio-links">
    <a href="https://www.usenix.org/system/files/nsdi21-lao.pdf" target="_blank" rel="noreferrer">原论文 ↗</a>
    <a href="https://www.usenix.org/conference/nsdi21/presentation/lao" target="_blank" rel="noreferrer">会议页 ↗</a>
    <a href="https://github.com/in-ATP/ATP" target="_blank" rel="noreferrer">代码 ↗</a>
  </span>
</div>
<details class="reading-primer">
<summary>30 秒术语速查（非在网聚合读者可展开）</summary>
<ul>
<li><strong>PS / Worker / DT</strong>：分布式训练（<em>Distributed Training</em>）中的参数服务器（<em>Parameter Server</em>）与计算节点。</li>
<li><strong>INC / INA</strong>：在网计算 / 在网聚合（<em>In-Network Aggregation</em>），把梯度相加卸载到可编程交换机数据面执行。</li>
<li><strong>ToR / Spine（叶脊架构）与 ECMP</strong>：每个机架顶部的接入交换机叫 <code>ToR</code>（叶交换机），机架之间由上层 <code>Spine</code>（脊核心交换机）全互联；<code>ECMP</code> 按流哈希在多条 Spine 路径间分流。</li>
<li><strong>PTA / TSO / MP-QP</strong>：<code>PTA</code>（<em>Peak Throughput Aggregators</em>）指达到峰值吞吐所需的最小聚合槽数；<code>TSO</code> 和 <code>MP-QP</code> 是提升端侧网卡发包效率的工程优化。</li>
</ul>
</details>
</div>

<div class="atp-toolbar">
  <div class="atp-view-btns">
    <button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
    <button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
  </div>
</div>

## 引言与动机

### 从已有能力引出多租户问题

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Introduction原文节选：已有工作、问题边界与系统目标。](figures/01-intro-gap.webp "Introduction原文节选：已有工作、问题边界与系统目标 · p.2")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">背景切入</span><strong>先说明 INC（在网计算）的重要性</strong>：将梯度聚合下推到网络内部，核心收益是减少`bandwidth consumption from workers to PS(s)`，从而推高梯度流总吞吐、缩短分布式训练时间。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">SOTA 边界</span><strong>用已有工作 SwitchML 认可 INC 价值，再划出未覆盖场景</strong>：重点指出当前 SOTA 尚未解决的核心问题——如何让在网聚合成为真正面向多租户、多机架/多交换机集群的网络服务（*making aggregation a true in-network service to be leveraged by multiple DT tenants in a multi-rack/multi-switch cluster*）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">理解批注</span><strong>关于“In-Network Service”的拔高立意</strong>：ATP 其实只有前两章提到了*in-network service*的 contribution，在实现部分并没有展开说明其端网协同如何进一步作为集群级服务向上支撑多应用，因此这里本质上是一种拔高立意的写作技巧（个人拙见）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">核心主题句</span><strong>顺势一句话引入全文目标</strong>：起手句 *“The key goal of our work is to speed up multiple DT jobs running simultaneously in a cluster by maximizing the benefits from in-network multi-switch aggregation, and distributing these benefits across multiple DT jobs in an equitable manner.”* ——<strong>一句话同时交代了核心贡献与多租户应用场景</strong>，非常值得系统论文借鉴。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">系统特性</span><strong>最后概括 ATP 的三项特性</strong>：提出 `a) dynamic aggregation`、`b) decentralized mechanisms`、`c) best-effort`。比较特别的是，论文正文并未严格按这三个词逐节展开，它们更像是作者在引言层给出的顶层抽象定义。

</div>
</div>
</aside>
</div>

### 引言中的分段式贡献

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Introduction结尾：协议协同、实现能力、实验结果。](figures/02-intro-contributions.webp "Introduction结尾：协议协同、实现能力、实验结果 · p.3")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">写作借鉴</span><strong>不必拘泥于 bullet list</strong>：系统论文常采用列表形式罗列贡献，但 ATP 没有用列表，而是采用<strong>三段自然递进</strong>的形式把“问题→实现突破→实验结论”串成完整叙事。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">核心问题</span><strong>核心矛盾在于语义冲突</strong>：在网聚合会在交换机里“吸收”原本直达接收端的梯度包，而传统端到端传输协议（TCP/RDMA）分不清“包被交换机合法聚合了”还是“包在半路丢了”，只能一律按丢包重传处理。因此，ATP 必须同时改写交换机数据面（`switch logic`）与主机端协议栈（`end-host networking stack`），构成完整的<strong>端网协同系统</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">实现</span><strong>交代 ATP 的实现克服了什么困难</strong>：直接阐明作者为了实现 ATP 克服了可编程交换机的哪些现有限制：`limited primitives`、`ungenerous memory limits`、`restricting reads/writes`以及浮点量化计算（`floating point quantization`）；并且说明端侧采用 kernel bypass 设计，不会影响传统网络栈对非 ATP 应用的服务。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">性能增益</span><strong>给出 ATP 的实验结论与量化收益</strong>：50% 聚合器预算下性能仅降`5–10%`、重度争用下优于 SOTA `38%`、多机架仿真减少`66%`网络流量、丢包恢复优于 SwitchML `34%`、开启 CC 带来`3×`加速。

</div>
</div>
</aside>
</div>

### Fig. 3 · 通信间隙与复用动机

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![原论文Figure 3：单Worker–PS的VGG16通信时间序列。](figures/03-fig3-on-off.webp "Figure 3：单Worker–PS的VGG16通信时间序列 · p.4")

</div>
<div class="atp-source-card">

![§2.2原文：作者明确指出静态分区阻止跨Job复用。](figures/04-service-motivation.webp "§2.2原文：作者明确指出静态分区阻止跨Job复用 · p.4")

</div>
<div class="atp-source-card">

![§2.2 Rethinking Reliability与Rethinking Congestion-Control原文批注。](figures/04b-rethinking-service.webp "§2.2 Rethinking Reliability与Rethinking Congestion-Control原文批注 · p.4")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">引出动机</span><strong>ATP 同样通过一个观察实验（Figure 3）来引出系统 Motivation</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">直接现象</span><strong>Fig. 3 直接展示的现象</strong>：VGG16 训练存在明显的 `on/off` 通信间隙，而非始终满载发包。<strong>这种计算与通信交织的特征，意味着交换机聚合资源并不会每时每刻都被同一作业占满，从而为多租户动态复用创造了机会。</strong>

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">作者推论</span><strong>由此引出的设计取舍</strong>：当 Job A 处于计算静默期（off phase）时，静态预留的槽位本可让给正在通信的 Job B；如果在资源争用时死等槽位，又会白白浪费链路带宽。因此，ATP 提出<strong>尽最大努力（best-effort）在网聚合 + 端侧 PS 回退</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">理解批注</span><strong>区分“间接现象”与“直接证据”</strong>：我认为单任务存在 on/off 是非常符合直觉的<strong>间接现象</strong>，而不是一种可以直接推论出多租户收益的直接证据（虽然这部分的逻辑符合直觉，但从“观察到单任务通信波动”到“推断存在跨任务复用机会”，再到“受控实验验证性能收益”，中间仍隔着一层推论）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Motivation 升级</span><strong>In-Network Aggregation as a Service</strong>：顺着引导出的 motivation，接着从端网协同的角度考虑了`Reliability`和`Congestion-Control`。这里确实构成了 In-Network Aggregation as a service 的基本框架，但作为一个真正的集群 service 仍有很多隔离与调度问题需要考虑；全文主要在这里引导出思路，后续重点并不在 service 抽象本身。

</div>
</div>
</aside>
</div>

## 系统设计与协议分工

### 系统运行路径与端网闭环

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![原论文Figure 4：同一系统中的交换机快路径与PS回退路径。](figures/37-fig4-overview.webp "Figure 4：同一系统中的交换机快路径与PS回退路径 · p.5")

</div>
<div class="atp-source-card">

![原论文Figure 7：理想情况下的交换机聚合处理逻辑流程图。](figures/05a-fig7-flowchart.webp "Figure 7：理想情况下的交换机聚合处理逻辑流程图 · p.7")

</div>
<div class="atp-source-card">

![§3.5：交换机处理分配、聚合与释放。](figures/05-switch-logic.webp "§3.5：交换机处理分配、聚合与释放 · p.7")

![§3.6：Worker / PS共同完成端到端聚合。](figures/06-host-logic.webp "§3.6：Worker / PS共同完成端到端聚合 · p.7")

![§3.7：正常流程之外，还要解释未完成片段如何恢复。](figures/07-reliability.webp "§3.7：正常流程之外，还要解释未完成片段如何恢复 · p.7")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">核心路径</span><strong>一句话交代基本思路：正常命中走交换机，冲突异常回退给 PS</strong>。Fig. 4 先用最小案例演示：A 片段命中空槽，直接在交换机内合并；B 片段命中忙槽，直接继续送往 PS 兜底，两种路径最终都由 PS 统一返回结果。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">PS 的角色</span><strong>PS 不是异常时才出现的组件</strong>：即便交换机完成了全部 SUM，聚合结果仍要送到 PS；由 PS 保存最终结果并负责广播参数 ACK 来释放交换机槽位。Overview 先展示“与原系统相比执行方式怎样改变”，再进入寄存器与位图细节。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">写作借鉴</span><strong>图 7 的“一图言之”表达形式</strong>：对于交换机内包含槽位分配、碰撞旁路、一级/二级位图切换、查重累加、计数判断与 ACK 释放的复杂流程，作者用 Figure 7 一张伪代码流程图完整呈现，描述复杂状态机时非常值得参考这种“一图言之”的形式。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">协议闭环</span><strong>为什么分别写 Switch Logic、End Host Logic 与 Reliability/CC？</strong>

- <strong>Switch Logic 回答局部动作</strong>：单包到来时检查哪个 slot、是否碰撞、是否重复、是否凑齐聚合；
- <strong>End Host Logic 回答端到端完成</strong>：Worker 如何发送与重传，PS 如何接收原始或部分聚合结果并反馈新索引；
- <strong>Reliability / CC 解释异常与资源压力</strong>：构成“<strong>本地执行→跨节点协作→异常下继续完成</strong>”的完整闭环。

</div>
</div>
<p class="atp-caution">原文把交换机状态称为 soft-state，但这不等于系统无状态，也不等于丢失后无成本。它的恢复依赖 Worker 和 PS 的协议配合。</p>
</aside>
</div>

### Fig. 5–6 · 包头与聚合槽

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![原论文Figure 5：16-byte ATP header。](figures/30-fig5-header.webp "Figure 5：16-byte ATP header · p.6")

</div>
<div class="atp-source-card">

![原论文Figure 6：聚合槽中的数据、成员、身份与时间状态。](figures/38-fig6-memory.webp "Figure 6：聚合槽中的数据、成员、身份与时间状态 · p.6")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">包头设计</span><strong>Figure 5（16-Byte ATP Header）携带的四类信息</strong>：

- <strong>是谁</strong>：`jobIDAndSequenceNumber`区分作业与梯度片段；
- <strong>去哪里</strong>：`aggregatorIndex`指向交换机中的聚合槽；
- <strong>该等谁</strong>：两组`bitmap0/1`与`fanInDegree0/1`分别表达两级聚合成员，`edgeSwitchIdentifier`选择当前聚合层；
- <strong>发生了什么</strong>：`collision`、`resend`、`ECN`、`overflow`与`isAck`标志表达控制事件。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">slot 状态</span><strong>Figure 6 将包头方向与交换机本地状态接起来</strong>：`value`保存部分和，`bitmap / counter`跟踪已到达贡献，`identifier`区分作业片段，`timestamp`记录最近一次聚合更新。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">物理边界</span><strong>动态分配的是槽的使用权，系统规模同时受元数据位宽限制</strong>：物理 register 池在交换机启动时固定建立，后续 Job 动态占用和复用固定槽位；同时由于单层寄存器仅支持`32-bit`值，两级 one-hot 位图的编码上限为`32 × 32 = 1024`台主机（`n-bit`对应`n²` Workers）。

</div>
</div>
<p class="atp-caution">注意：`bitmap0`的一位表示本机架组内 Worker；`bitmap1`的一位表示第二级的远端机架输入组或本地 Worker，两者不是两个“全局 Worker 位图”。</p>
</aside>
</div>

## 跨机架两级聚合

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§3.4原文：跨机架聚合与内部路由变化的权衡。](figures/08-inter-rack.webp "§3.4原文：跨机架聚合与内部路由变化的权衡 · p.6")

![§3.4跨页续文：两级位图与汇聚点扩展条件。](figures/08b-inter-rack-cont.webp "§3.4跨页续文：两级位图与汇聚点扩展条件 · p.6")

</div>
<div class="atp-source-card">

![RSS与ATP跨机架两级聚合的数据流对比。](figures/08c-rss-vs-atp-diagram.webp "RSS与ATP跨机架两级聚合的数据流对比")

</div>
<div class="atp-source-card">

![原论文Figure 9：PS接在SW2，六个Worker分布在三个机架。](figures/39-fig9-topology.webp "Figure 9：PS接在SW2，六个Worker分布在三个机架 · p.11")

![跨机架评估原文：测量PS接收流量，而非真实吞吐。](figures/09-rss-evidence.webp "跨机架评估原文：测量PS接收流量，而非真实吞吐 · p.11")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">核心概念区分</span><strong>跨机架聚合 vs. 单机架方案（RSS）</strong>：ATP 专门区分了跨机架两级聚合与仅做机架内聚合的 RSS。所谓 Inter-rack Aggregation，是指<strong>在 PS 所在的机架 ToR 交换机（SW2）上再做一次二级聚合</strong>，从而减少涌向 PS 最后一跳的冗余数据份数。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">RSS 的问题</span><strong>只做本地 ToR 聚合（左图 RSS）的代价</strong>：Rack 0（`W0=1, W1=2`）在 `SW0` 算出 `SUM=3`，Rack 1 在 `SW1` 算出 `SUM=7`，Rack 2 在 `SW2` 算出 `SUM=11`——三份中间结果仍要分别穿过 `SW2` 进入 PS（<strong>发送三份数据 3、7、11</strong>），在 `SW2 → PS` 最后一跳形成 `3×` 流量。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">核心网权衡</span><strong>为什么不把聚合上移到 Spine 核心交换机？</strong>在数据中心常见的叶脊（Leaf-Spine）架构中，每个机架顶部的接入交换机称为 ToR（叶），它们向上与多台 Spine（脊核心交换机）全互联以提供跨机架多路径。如果把聚合放到 Spine 层，网络内部的 ECMP 动态路由会随时改变某台 Spine 实际看到哪些梯度流（无法事先确定自己的 fan-in 汇聚度），迫使路由与聚合槽分配深度耦合，极大增加协议复杂度。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">ATP 两级设计</span><strong>Worker ToR 做第一级 + PS ToR 做第二级（右图 ATP）</strong>：远端 `SW0 (SUM=3)` 与 `SW1 (SUM=7)` 的结果汇入必经点 `SW2` 后，与本机架 `W4=5, W5=6` 在 `SW2` 内合并为 `3+7+5+6 = 21`，<strong>最终只向 PS 发出一份数据（21）</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">实验闭环</span><strong>设计点、基线与指标严密对应（§5.2.2 Fig. 9）</strong>：“为什么要做二级聚合”直接对标“只做本地聚合的 RSS 基线”，落到量化指标就是“PS 接收流量减少 66%（三份变一份）”。

</div>
</div>
<p class="atp-caution">这项跨机架实验使用 Tofino 软件模拟器（因实验室只有一台物理 Tofino 交换机）。原文明确说明模拟器不能测真实吞吐；3×指 PS 接收流量之比，不能转写成训练速度提高 3×。</p>
</aside>
</div>

## 碰撞恢复与回收

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§3.6：先到的贡献绕过交换机，后到的贡献却留在交换机，形成停滞。](figures/31-collision-stall.webp "§3.6：先到的贡献绕过交换机，后到的贡献却留在交换机，形成停滞 · p.8")

![§3.6右栏续文：PS通过返回参数包反馈新的aggregator index。](figures/32-rehash-feedback.webp "§3.6右栏续文：PS通过返回参数包反馈新的aggregator index · p.8")

</div>
<div class="atp-source-card">

![§3.7续页：第一级发送partial，第二级放弃状态并转发重传。](figures/33-recovery-two-levels.webp "§3.7续页：第一级发送partial，第二级放弃状态并转发重传 · p.9")

![原论文Figure 17：重复与非重复重传最终都进入发送和释放分支。](figures/40-fig17-recovery.webp "Figure 17：重复与非重复重传最终都进入发送和释放分支 · p.9")

</div>
<div class="atp-source-card">

![§3.7：由parameter packet访问触发的超时回收。](figures/34-timeout-reclamation.webp "§3.7：由parameter packet访问触发的超时回收 · p.9")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">异常场景</span><strong>具体卡死情形（Collision Stall）</strong>：早到的 `W0/W1` 因目标槽位正忙被打上 collision 直达 PS；晚到的 `W2/W3` 抵达时该槽位恰好腾空并留在交换机内聚合。此时交换机死等凑齐四份贡献，而前两份早已绕过交换机去了 PS，于是陷入停滞。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">双重机制</span><strong>重传解决当前片段，Rehash 改善未来映射</strong>：

- <strong>超时重传（Retransmission）</strong>：将停滞纳入丢包恢复，由端侧超时重发`resend=1`梯度包，最终在 PS 补齐计算；
- <strong>重哈希（Rehash）</strong>：PS 根据 collision 标志计算并反馈新`aggregatorIndex`，让 Worker 在后续迭代避开容易冲突的位置。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">两级恢复差异</span><strong>两级恢复不同，来自两级状态粒度不同（对应 Figure 17）</strong>：

- <strong>第一级（Worker ToR）</strong>：保存组内细粒度 Worker `bitmap0`，能判断某个重传贡献是否已计入，因此直接送出已有 partial 并释放 slot（注：附录 A.1 Fig. 17 补齐了重要分支——即使重传包已被计入，同样会发送已有 partial 并释放槽位）；
- <strong>第二级（PS ToR）</strong>：对每个第一级机架组只保留`1 bit`，不知道该组内部具体哪些 Worker 已包含在数值中，因此直接清空放弃该层状态，把重传包透传交给 PS。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">槽位回收</span><strong>Timestamp 的活性用途</strong>：Job 异常退出后，PS 可能永远不再返回匹配 ACK。ATP 在处理后续访问该 index 的报文时，顺便检查对应状态`timestamp`是否超时，以访问驱动的方式回收遗留 slot。

</div>
</div>

<p class="atp-caution">Bitmap 能发现重叠，但不能拆开已累加的数值（例如<code>sum(W0,W1,W2)</code>不能仅凭 bitmap 减去 W0），因此必须结合 PS 侧去重与端到端重传共同保证正确性。</p>
</aside>
</div>

## 拥塞控制

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![原文：从aggregator竞争，到RTT、ECN与拥塞反馈。](figures/11-ecn.webp "原文：从aggregator竞争，到RTT、ECN与拥塞反馈 · p.9")

![§3.7右栏续文：ECN经parameter packet返回所有Worker。](figures/11b-ecn-cont.webp "§3.7右栏续文：ECN经parameter packet返回所有Worker · p.9")

![原文：初始窗口、slow-start threshold与减半规则。](figures/12-aimd.webp "原文：初始窗口、slow-start threshold与减半规则 · p.9")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">信号选择</span><strong>为什么不能直接用 TCP 的 RTT 做拥塞控制？</strong>因为多 Worker 聚合存在天然的<strong>同步等待延迟</strong>——早发包的 Worker 必须等其他慢 Worker 到达后才能收到 Parameter ACK，即便网络毫无拥塞，它测到的 RTT 也会被人为拉长。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">ECN 合并</span><strong>用交换机 ECN 标识拥塞，且聚合时绝不能把标记“吃掉”</strong>：ATP 以交换机 ECN 作为主拥塞信号，每份分片包的 ECN 位通过按位或（`0 OR 1 OR 0 = 1`）合并进聚合槽（对应 Fig. 7 步骤 ⑦）——只要任意输入分支经历拥塞，聚合输出就会保留该标记。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">窗口调节</span><strong>把合并后的 ECN 反馈给全体 Worker 同步降速</strong>：ECN 标记随聚合结果抵达 PS 后，再复制到广播给全体 Worker 的 Parameter ACK 中，使同一作业的所有 Worker 收到一致的拥塞信号并调节发送窗口（初始 `200 packets`，慢启动每 ACK `+1 MTU`，拥塞避免每窗口 `+1 MTU`，收到 ECN 则窗口减半并更新阈值），从而化解多租户拥塞。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">丢包协同</span><strong>结合三个乱序 ACK 协同降速</strong>：当端侧连续收到 <strong>three out-of-order ACKs</strong> 时，说明链路很可能发生了拥塞丢包，此时同样触发发送窗口减半，及时缓解链路压力。

</div>
</div>
<p class="atp-caution">ECN 是 collective-level 的拥塞通知；乱序 ACK 参与丢失检测并触发降窗。ECN 自身不负责补齐丢失贡献，数据恢复仍由重传协议完成。</p>
</aside>
</div>

## 实现与端侧优化

### 交换机限制与端侧优化

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Implementation开头与two-pass描述。](figures/13-implementation.webp "Implementation开头与two-pass描述 · p.10")

![原文关于bitmap重排与跨packet分配／释放的描述。](figures/14-rmw.webp "原文关于bitmap重排与跨packet分配／释放的描述 · p.10")

</div>
<div class="atp-source-card">

![原文：BytePS plugin、TSO、MP-QP与端侧多线程负载均衡。](figures/15-host-offload.webp "原文：BytePS plugin、TSO、MP-QP与端侧多线程负载均衡 · p.10")

![§4 Baseline Implementation：两端同用TSO / MP-QP，SwitchML基线未加two-pass。](figures/44-baseline-two-pass.webp "§4 Baseline Implementation：两端同用TSO / MP-QP，SwitchML基线未加two-pass · p.10")

</div>
<div class="atp-source-card">

![原论文Figure 19：依次启用TSO、MP-QP、two-pass的吞吐变化。](figures/41-fig19-offloads.webp "Figure 19：依次启用TSO、MP-QP、two-pass的吞吐变化 · p.21")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">
<span class="atp-tag">开篇结构</span><strong>§4 Implementation 开篇重申系统全貌（值得借鉴的写法）</strong>：首句直接拎出实现的两大块——`(i) the protocol logic on P4 switches and end host` 与 `(ii) hardware offloads to optimize small-packet performance`，让读者进入工程细节前先看清全局。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">交换机实现</span><strong>给出关键实现细节描述，不影响主线阅读但能勾起读者兴趣的细节放到附录</strong>：

- <strong>Two-pass 突破解析限制</strong>：前人单次过流水线（single pass）包长受限于`184B`；ATP 混用`resubmit`与`recirculate`实现<strong>two-pass</strong>，将最大包长提升至`306B`（留出 4 个 switch stages 给控制逻辑），并把流水线排布细节引向附录`§C`；
- <strong>突破单次寄存器访问限制（Control logic）</strong>：利用向 bitmap 写 1 的幂等性（`old_bitmap OR packet_bitmap`），在一次 stateful ALU 操作中把旧 bitmap 输出到 metadata 并同时写回置位后的新值，后续读取 metadata 判断是否重复并决定是否执行 SUM（核对作者公开代码[`common.p4`](https://github.com/in-ATP/ATP/blob/main/p4src/includes/common.p4#L27-L35)确认）；同时用梯度包分配槽位、用参数包释放槽位（跨包拆分访问）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">
<span class="atp-tag">协议栈嵌入</span><strong>端侧框架透明集成</strong>：ATP 实现为 <strong>BytePS plugin</strong>，无缝接入 PyTorch、TensorFlow 与 MXNet，在底层拦截 `Push` 和 `Pull` 调用，训练应用代码零修改。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">
<span class="atp-tag">系统级优化</span><strong>端侧小报文收发优化与多线程协同</strong>（这类工程细节放在 §4 恰到好处）：

- <strong>网卡硬件卸载（TSO + MP-QP）</strong>：发送端利用`TSO`将分片卸载至 NIC 并通过大块 DMA 提升 PCIe 带宽；接收端利用`MP-QP`让单个描述符指定多个连续报文缓冲，将 NIC 内存占用降低至少`512×`，大幅减少收发调用与描述符 DMA 次数；
- <strong>多线程负载均衡调度器</strong>：为了防止多线程处理报文时负载不均，每个 Worker 设置一个中心化调度器（centralized scheduler），维护各线程的总负载，收到待发送 tensor 时提取其大小并分配给当前负载最轻的线程。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">公平对照与消融</span><strong>透明交代 Baseline 配置，剥离工程优化收益</strong>：`Baseline Implementation` 明确说明复现的 SwitchML 基线在端侧同样开启了 TSO 和 MP-QP（仅未加交换机 two-pass，包长 `180 B`）；并在附录 `§D.1`（Fig. 19）逐项归因 TSO `3×`、MP-QP `1.47×`、two-pass `1.3×`（合计约 `6×`）的独立贡献，保证对比绝对公平。

</div>
</div>
</aside>
</div>

### 量化与溢出回退

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§3.8：数值饱和后保留异常，继续完成贡献跟踪。](figures/35-saturation-recovery.webp "§3.8：数值饱和后保留异常，继续完成贡献跟踪 · p.9")

![§3.8跨页续文：所有Worker向PS重发原始浮点梯度。](figures/36-saturation-cont.webp "§3.8跨页续文：所有Worker向PS重发原始浮点梯度 · p.9")

![原文将overflow correction与packet-loss recovery类比。](figures/16-overflow-cost.webp "原文将overflow correction与packet-loss recovery类比 · p.9")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">数值与控制分离</span><strong>数值冻结，但完成状态继续走</strong>：ATP 把 FP32 乘以`10^8`后量化为 INT32。一旦累加溢出，交换机用饱和值（saturated value）冻结异常，不再相信该槽数值结果；但<strong>bitmap 与完成计数仍继续正常推进</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">端侧重算</span><strong>凑齐后回退端侧浮点求和</strong>：当完成条件达到后，PS 收到带`overflow`标志的报文，随即请求该片段的原始 FP32 梯度，由所有 Worker 重传并在端侧重新精确求和。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">论证链条</span><strong>学论证方式，也看类比边界</strong>：作者先承认最坏情况下要重传整个 iteration 的梯度→再引用低丢包率（`< 0.1%`）下训练吞吐无退化的实验→最后指出所测主流模型训练中实际 overflow 频率极低（`< 0.1%`），形成“<strong>异常代价→恢复实验→实际发生频率→应用总体收益</strong>”的完整论证链。

</div>
</div>
</aside>
</div>

## 实验设计与消融

### 实验指标、基线与工作负载

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Evaluation开头列出六个问题，并指向对应小节。](figures/29-evaluation-questions.webp "Evaluation开头列出六个问题，并指向对应小节 · p.10")

</div>
<div class="atp-source-card">

![三个指标：training throughput、TTA、aggregation throughput。](figures/19-metrics.webp "三个指标：training throughput、TTA、aggregation throughput · p.11")

![三类baseline：BytePS、SwitchML、Horovod。](figures/17-baselines.webp "三类baseline：BytePS、SwitchML、Horovod · p.11")

![真实模型与持续4 MB tensor微基准。](figures/18-workloads.webp "真实模型与持续4 MB tensor微基准 · p.11")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">评估主线</span><strong>Evaluation 开篇通过 6 个问题展示清晰的实验对比思路+对应的章节</strong>：先列出要回答的 6 个核心问题（单任务性能`§5.2.1`、跨机架`§5.2.2`、恢复开销`§5.2.3`、量化与精度`§5.3`、多租户动态分配`§5.4`、拥塞控制`§5.5`），让读者在看图前先清楚每一节为什么存在。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Metric</span><strong>三项核心性能指标</strong>：

- <strong>Training throughput</strong>：面向 DT 任务的训练吞吐（按 Worker 数归一化的`images/sec`）；
- <strong>Time-to-accuracy (TTA)</strong>：达到目标或最高精度所需的训练时间（证明加速同时不损模型收敛质量）；
- <strong>Aggregation throughput</strong>：面向微基准的聚合吞吐（每个 Worker 每秒收到的参数总字节数`Gbps`）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Baselines</span><strong>第五章的 Baseline 详细说明</strong>：

- <strong>BytePS（TCP / RoCEv2 RDMA）</strong>：同为 Worker–PS 架构，除默认`Nto1`（单 PS）外，还专门优化配置了与 Worker 数相等的<strong>多 PS 模式（`NtoN`，将 N 个 PS 与 N 个 Worker 同机共置）</strong>以消除单 PS 接收瓶颈；
- <strong>SwitchML</strong>：作者公平复现的单任务在网聚合 SOTA 基线；
- <strong>Horovod（TCP / RDMA）</strong>：代表 Ring All-Reduce 架构的主流基线。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Workloads</span><strong>Workload 的选择说明</strong>：

- <strong>真实模型</strong>：评估 7 种主流模型，重点以<strong>VGG16（528MB，代表网络通信密集型）</strong>和<strong>ResNet50（98MB，代表计算密集型）</strong>作为核心代表（默认 8 Workers）；
- <strong>合成微基准（Aggregation Microbenchmark）</strong>：每个 Worker 持续反复传输等大小`4MB` tensor（BytePS 支持的最大尺寸），<strong>始终有数据发送、没有任何"off"阶段</strong>，用于剥离计算间隔测试极限持续聚合性能。

</div>
</div>
</aside>
</div>

### Fig. 12 · 多任务端到端验证

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![原文：两个VGG16 Job，各3 Workers，一台交换机模拟dumbbell。](figures/20-tta-dumbbell.webp "原文：两个VGG16 Job，各3 Workers，一台交换机模拟dumbbell · p.12")

![原论文Figure 12；曲线展示Top-5 accuracy随时间变化。](figures/21-fig12-tta.webp "Figure 12；曲线展示Top-5 accuracy随时间变化 · p.12")

</div>
<div class="atp-source-card">

![标准Dumbbell拓扑与ATP双Job逻辑拓扑示意图。](figures/20b-dumbbell-topology.webp "标准Dumbbell拓扑与ATP双Job逻辑拓扑示意图")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">实验构造</span><strong>单台交换机模拟双 Job 争用 100Gbps 瓶颈的 Dumbbell 拓扑</strong>：同时运行 2 个 VGG16 任务（每个 Job 各 3 个 Workers + 1 个 PS），将每个 Job 的 1 个 Worker 与另外 2 个 Workers 分隔在瓶颈两侧，使两个 Job 的跨侧流量共享一条`100Gbps`链路。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">拓扑理解</span><strong>结合逻辑结构图理解单交换机放置（见左下重绘图）</strong>：

- <strong>标准 Dumbbell 拓扑</strong>：左右各有一台交换节点（`R1`、`R2`），所有跨侧流量共享中间`100Gbps` Bottleneck 链路；
- <strong>ATP 单交换机下的双 Job 逻辑结构</strong>：对于<strong>Job A</strong>，`worker 1`在左、`worker 2/3`在右（`1 : 2`跨侧）；对于<strong>Job B</strong>，`worker 2/3`在左、`worker 1`在右（`2 : 1`跨侧），两幅图中的`switch`为同一台物理交换机。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">实验结论</span><strong>Figure 12 端到端收敛加速</strong>：在双任务共享瓶颈下，ATP 的 Job 1 与 Job 2 达到`75%` Top-5 精度的训练时间（TTA）显著短于 BytePS NtoN RDMA 与 Horovod RDMA。

</div>
</div>
<p class="atp-caution">注：共享同一台物理 switch 不自动等于共享 100G 物理链路，具体取决于哪条端口/回环链路由两 Job 共同经过；Figure 12 提供的是端到端 TTA 证据。</p>
</aside>
</div>

### Fig. 13a–b · 动态共享与哈希收敛

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§5.4.1 Dynamic vs. Static Sharing原文批注：PTA标定与动态共享。](figures/22a-sec541-text.webp "§5.4.1 Dynamic vs. Static Sharing原文批注：PTA标定与动态共享 · p.12")

![原论文Figure 13a：横轴PTA比例，纵轴训练吞吐。](figures/22-fig13a-throughput.webp "Figure 13a：横轴PTA比例，纵轴训练吞吐 · p.12")

</div>
<div class="atp-source-card">

![§5.4.1 Figure 13b原文批注：500ms后重哈希收敛。](figures/23a-fig13b-text.webp "§5.4.1 Figure 13b原文批注：500ms后重哈希收敛 · p.13")

![原论文Figure 13b：每10 ms的PS aggregation次数。](figures/23-fig13b-collisions.webp "Figure 13b：每10 ms的PS aggregation次数 · p.13")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">对比基线</span><strong>ATP 动态共享 vs. SwitchML 平均静态分区扩展</strong>：同时启动 3 个相同的 VGG16 任务连接至一台交换机；ATP 动态共享所有 aggregator（任一任务进入 off 阶段时其槽位可供其他任务借用），而静态方案对 SwitchML 做平均静态分区扩展（每个任务固定分配`1/3`的 aggregators）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">标定 PTA</span><strong>先标定单作业跑满峰值吞吐所需的聚合槽数（`100% PTA = 1980`）</strong>：这应当是对单个作业逐步调节聚合槽数量标定出的基准值（真实多租户下，不同模型所需的 PTA 规模各有差异）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">物理机理</span><strong>为什么聚合槽数量直接决定吞吐上限？</strong>因为<strong>聚合槽总数决定了交换机能同时承载的在途聚合并发窗口</strong>，只有槽位足够多，才能持续喂满交换机到 PS 的链路带宽。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">33% 压测</span><strong>将总预算压低到 33% PTA（`660` 个槽）</strong>：面对 3 个并发作业，把总资源压到 `33%` 恰好意味着<strong>全部槽位只够 1 个作业独自打满带宽</strong>，从而精准构造出资源紧缺的竞争场景，凸显动态复用的收益（不过单看 Fig. 13a 汇总曲线本身信息略简略）。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Hash 收敛</span><strong>Fig. 13(b)：观察 Hash 碰撞回退频次的动态收敛</strong>。在 `100% PTA` 启动初期，各作业存在一定哈希冲突并回退到 PS；随后靠<strong>动态哈希避碰（hash-collision avoidance）</strong>在约 `500 ms`（横轴刻度 50，每格 `10 ms`）内将碰撞逐步压到 0。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">读图存疑</span><strong>Figure 13(b)未交代清楚的细节</strong>：这里原文没具体介绍该子图对应哪个 workload 阶段下的多 job（初看容易猜测是否只是简单的 allreduce-microbenchmark），而且<strong>没介绍这里的多 job 是同时同步启动还是异步启动，对于横轴`35`（即`350ms`）左右的 hash 碰撞突发尖峰也没有给出解释</strong>。

</div>
</div>
</aside>
</div>

### Fig. 13c–14 · 资源不足与多任务消融

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§5.4.1 Figure 13c正文：当一个Job进入off阶段时其余Job的在网聚合次数上升。](figures/24a-fig13c-text.webp "§5.4.1 Figure 13c正文：当一个Job进入off阶段时其余Job的在网聚合次数上升 · p.13")

![原论文Figure 13c：33% PTA时，三个Job的在网聚合次数。](figures/24-fig13c-sharing.webp "Figure 13c：33% PTA时，三个Job的在网聚合次数 · p.13")

</div>
<div class="atp-source-card">

![§5.4.2正文：Hash-based dynamic、Linear-based dynamic与Static的扩展对比。](figures/25a-sec542-text.webp "§5.4.2正文：Hash-based dynamic、Linear-based dynamic与Static的扩展对比 · p.13")

![原论文Figure 14：不同Job数下的hashing对照。](figures/25-fig14-hashing.webp "Figure 14：不同Job数下的hashing对照 · p.13")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">动态性展示</span><strong>Fig. 13(c)：直击 33% PTA 资源紧缺下的动态错峰复用</strong>。曲线记录每 `10 ms` 内各作业在交换机完成的聚合次数：当某个作业进入 off phase（例如 sample 120 处红色 Job 3 归零）时，其余正在通信的 Job 1 与 Job 2 的在网聚合量立刻抬升，直到 sample 180 处 Job 3 恢复通信。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">批判思考</span><strong>机制有效性与应用/系统服务级性能的边界</strong>：其实相反我倒是感觉 Figure 13(a/b/c)这三个动态 multi-job 的实验数据，并没有很好地体现在<strong>application-level 或者完整系统服务（in-network service）</strong>下的复杂多租户性能，更多<strong>只能说明动态共享与重哈希机制本身的有效性</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">大规模消融</span><strong>Fig. 14（§5.4.2）：扩展到 2–8 个作业的哈希机制消融</strong>。对比 `Hash-based dynamic`（随机化哈希）、`Linear-based dynamic`（按 `index = seq_num % N` 顺序映射）与 `Static` 静态分区，证明若关闭随机化哈希，多作业连续梯度分片会剧烈撞槽并诱发大量重传。

</div>
</div>
</aside>
</div>

### Fig. 15 · 拥塞控制消融

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§5.5 With other ATP traffic原文：50%聚合器预算触发8-to-1 PS incast。](figures/26a-sec55-other-atp-text.webp "§5.5 With other ATP traffic原文：50%聚合器预算触发8-to-1 PS incast · p.14")

</div>
<div class="atp-source-card">

![原论文Figure 15：有／无CC的goodput时间序列。](figures/26-fig15-cc.webp "Figure 15：有／无CC的goodput时间序列 · p.13")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">

<span class="atp-tag">实验构造</span><strong>拥塞控制消融实验（对比非常直观）</strong>：启动 1 个 8-Worker VGG16 作业跑 10 轮迭代，故意只给峰值所需聚合槽的 `50%`，借此稳定模拟多租户抢槽后的回退压力。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Incast 成因</span><strong>为什么槽位不足会立刻诱发 Incast？</strong>因为 ATP 在槽位竞争失败时会把分片直接回退给 PS——当 50% 流量绕过交换机、由 8 个 Worker 同时直扑单台 PS 时，就会在 PS 入口形成剧烈的 <strong>8-to-1 Incast</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">ATP with CC</span><strong>开启拥塞控制的表现（红线）与遗留疑问</strong>：在 PS 总接收带宽饱和于 `60 Gbps`（见 `§D.1`）的前提下，带 CC 的 ATP 让 8 个 Worker 各自稳定维持约 <strong>`7.5 Gbps`</strong>（训练吞吐 `66.8 img/s`）。<strong>不过原文并未解释红线为何会出现激增，尤其是训练尾声的那次显著尖峰。</strong>

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">ATP without CC</span><strong>关闭拥塞控制的崩溃表现（绿线）</strong>：失去 CC 后，Incast 引发高频丢包与重传——<strong>大多数时间聚合都在超时空等</strong>，goodput 在 `4 Gbps` 与 `0` 之间剧烈震荡，训练吞吐暴跌 `65%` 至 `23.2 img/s`。

</div>
</div>
</aside>
</div>

### Fig. 16、20 · 背景流量与公平性

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§5.5 Effectiveness of Congestion Control原文批注：背景流量共存实验设置。](figures/27c-sec55-text.webp "§5.5 Effectiveness of Congestion Control原文批注：背景流量共存实验设置 · p.13")

</div>
<div class="atp-source-pair">
<div class="atp-source-card">

![§5.5 Figure 16a正文批注：VGG16需求低于fair share时的max-min公平分配。](figures/27d-fig16a-text.webp "§5.5 Figure 16a正文批注：VGG16需求低于fair share时的max-min公平分配 · p.14")

</div>
<div class="atp-source-card">

![§5.5 Figure 16b正文：Microbenchmark需求高于fair share时的平分带宽。](figures/27e-fig16b-text.webp "§5.5 Figure 16b正文：Microbenchmark需求高于fair share时的平分带宽 · p.14")

</div>
</div>
<div class="atp-source-pair">
<div class="atp-source-card">

![原论文Figure 16a：VGG16与普通流量共享带宽。](figures/27a-fig16-vgg.webp "Figure 16a：VGG16与普通流量共享带宽 · p.13")

</div>
<div class="atp-source-card">

![原论文Figure 16b：持续微基准与普通流量共享带宽。](figures/27b-fig16-micro.webp "Figure 16b：持续微基准与普通流量共享带宽 · p.13")

</div>
</div>
<div class="atp-source-card">

![原论文Figure 20：相同与异构作业的归一化训练吞吐。](figures/42-fig20-sharing.webp "Figure 20：相同与异构作业的归一化训练吞吐 · p.22")

![§D.2的原文结论：相似负载较均衡，异构负载存在偏向。](figures/43-d2-fairness.webp "§D.2的原文结论：相似负载较均衡，异构负载存在偏向 · p.22")

</div>
</div>

<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step atp-step-Reflect">

<span class="atp-tag">系统完整性</span><strong>与传统背景流量共存验证</strong>：ATP 难能可贵的地方在于，从协议设计到评估都把与常规 TCP/RDMA 流量和平共存纳入考量——专门构造了存在满速背景流竞争的受控实验。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Fig. 16(a)</span><strong>真实 VGG16 负载（需求低于 Fair Share）</strong>：`25s–75s` 间叠加 ATP 流量后，系统在<strong>保障 VGG16 吃满自身需求峰值（黑虚线）的前提下，把全部剩余带宽动态让给 non-ATP 流量，两者之和（红线）紧贴总带宽</strong>——实现了理想的 <strong>max-min 公平分配</strong>。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">Fig. 16(b)</span><strong>Microbenchmark 满载压测（需求高于 Fair Share）</strong>：去掉计算间隙把 ATP 流量拉满后，<strong>ATP 并未霸占全部带宽，而是与 non-ATP 流量近似平分链路，且总吞吐紧贴 100 Gbps 线速</strong>，公平性与利用率兼得。

</div>
<div class="atp-arrow">↓</div>
<div class="atp-step">

<span class="atp-tag">附录边界</span><strong>附录 Fig. 20：坦诚交代多租户公平性的真实边界</strong>。对比 VGG16 的 `3+3` 与 `2+5` Worker 组合及 `VGG16 + ResNet50` 异构混跑：相似负载下分配均衡，但在异构任务间，无中心抢占机制会自然偏向 <strong>Worker 更少（单槽等待更短）或模型更大（发包更密）</strong>的一方。

</div>
</div>
</aside>
</div>

## 研究与写作方法

<div class="atp-quick-index">

|值得复用的研究与写作方法| ATP 中的对应位置|迁移到自己系统工作时的检验问题|
| :--- | :--- | :--- |
| <strong>先改变问题场景，再介绍系统</strong> | §1 Introduction：从单任务 SwitchML 走向多租户多机架共享|变化的核心是 workload 特性、服务抽象，还是底层硬件平台限制？ |
| <strong>用直观观察实验引出 Motivation</strong> | §2.2 Figure 3：展示 VGG16 的`on/off`通信间隙|观察到的是间接现象还是直接证据？如何用后续受控实验闭环验证？ |
| <strong>复杂协议流程“一图言之”</strong> | §3.5 Figure 7：用单张流程图讲清交换机全部分支|能否把分散在多段文字里的状态机分支浓缩成一张自包含的逻辑流程图？ |
| <strong>实现章节开篇重申架构，细节引向附录</strong> | §4 Implementation：开篇点明两部分组成，流水线细节放`§C` |哪些是支撑核心叙事的系统折中（放正文），哪些是可复现工程细节（放附录）？ |
| <strong>利用运算性质突破硬件单次访问限制</strong> | §4 Control logic：利用 bitmap 按位或（`OR`）置位的幂等性|面对硬件流水线单次读写约束时，能否利用状态幂等性或跨包拆分重排依赖？ |
| <strong>突出 Baseline 的公平实现与独立消融</strong> | §4 Baseline Implementation +附录 Figure 19 |基线是否开启了同等的端侧工程优化（TSO/MP-QP）？系统加速比中工程优化与核心机制各占多少？ |
| <strong>实验开篇先立问题清单，再逐节对标验证</strong> | §5 Evaluation：6 个问题对应`§5.2–5.5`，先校准 PTA 再做`33%`压测|每张实验图回答的具体问题是什么？除了吞吐均值，时序图能否解释内部机制（以及是否存在未解释的尖峰）？ |

</div>


</div>