---
title: 读 DeepSeek-V3 硬件启示录：从互联带宽到访存语义
date: 2025-08-22
series: Paper Reading
slug: deepseek-v3-isca25
description: 从 MoE 推理的互联带宽上限、低精度计算与 LogFMT 通信压缩，到节点限制路由、SM 开销与接收端访存顺序语义，拆解 DeepSeek-V3 给下一代 AI 硬件提出的架构需求。
author: Kugai Chen
language: zh-CN
related: enso-osdi23, hardware-domain-specific-design-2022-2026
---

<div class="atp-reading inalloc-reading deepseek-reading" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">这篇发表于 ISCA 2025 的论文极具分量——一家真正跑通超大规模 MoE 集群的团队，站在实战一线反过来给下一代 GPU、网卡和互联硬件列出了一份“架构反思清单”。结合近期网络与系统顶会的脉络重读之后，本文围绕<strong>互联带宽上限、低精度与通信压缩、节点限制路由与 SM 开销、自适应路由与访存顺序语义</strong>四条主线，拆解其中最值得硬件与系统研究者关注的洞见。</p>
<div class="atp-biblio">
<em class="atp-paper-title">Insights into DeepSeek-V3: Scaling Challenges and Reflections on Hardware for AI Architectures</em>
<span>Chenggang Zhao 等 · <strong class="atp-paper-venue">ISCA 2025</strong></span>
<span class="atp-biblio-links"><a href="https://doi.org/10.1145/3695053.3731412" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/1940062849008379451" target="_blank" rel="noreferrer">知乎原文 ↗</a></span>
</div>
<details class="reading-primer">
<summary>30 秒术语速查（非大模型 Infra 读者可展开）</summary>
<ul>
<li><strong>MoE / EP（专家并行）</strong>：混合专家模型把不同专家（子网络）分布到不同 GPU 上；推理每个 token 时需先经 <code>dispatch</code> 发给选中专家，算完再经 <code>combine</code> 汇总回来（all-to-all 通信）。</li>
<li><strong>TPOT（Time Per Output Token）</strong>：生成一个输出 token 的平均耗时，直接决定用户看到的打字机速度。</li>
<li><strong>IB / NVLink（Scale-out vs Scale-up）</strong>：InfiniBand（IB）用于服务器之间互联（scale-out），NVLink 用于单机内 GPU 之间高速互联（scale-up）。</li>
<li><strong>SM（Streaming Multiprocessor）</strong>：GPU 的核心计算单元；如果通信也要占用 SM，就会挤占有效算力。</li>
</ul>
</details>
</div>

<div class="atp-toolbar"><div class="atp-view-btns">
<button type="button" class="atp-view-btn active" data-view="split" aria-pressed="true">图文对照</button>
<button type="button" class="atp-view-btn" data-view="wide" aria-pressed="false">上下阅读</button>
</div></div>

## 带宽吞吐量决定 MoE 推理速度的上限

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
<p>专家并行（EP）可以把超大 MoE 模型的权重摊到多卡上实现快速推理，但代价是每个 token 都必须通过 <code>all-to-all</code> 在网络中来回穿梭。因此，推理速度同时受限于两件事：</p>
<ul>
<li>每个 worker 计算 token 的速度；</li>
<li><strong>节点间互联带宽传输 token 的速度</strong>。</li>
</ul>
</div>
<div class="atp-step">
<p>以 DeepSeek-V3 的架构做一笔直观的通信账。<code>all-to-all</code> 分两步：第一步 <code>dispatch</code> 用 <strong>FP8</strong>（1 Byte），第二步 <code>combine</code> 为保精度用 <strong>BF16</strong>（2 Bytes），同时用两个微批次重叠计算与通信。</p>
<p>假设单批输入 32 个 token，每个 token 是长度 7K 的向量，路由到 1 个共享专家 + 8 个路由专家，节点间 InfiniBand（IB）带宽为 400 Gbps（即 50 GB/s），单次双阶段通信时间为：</p>
<p class="reading-formula">(1 Byte + 2 Bytes) × 32 × (8 + 1) × 7K ÷ 50 GB/s = 120.96 μs</p>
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
<p><strong><code>120.96 μs</code> 已包含 dispatch 与 combine 两次通信。</strong></p>
<div class="atp-arrow" aria-hidden="true">↓</div>
<p>在双微批次完美重叠的理想情形下，每层耗时约 <strong><code>120.96 μs × 2 = 241.92 μs</code></strong>；DeepSeek-V3 共 61 层，理论 <strong>TPOT = 14.76 ms</strong>（约 67 tokens/s）。</p>
</div>
<div class="atp-step">
<p>如果未来节点间互联带宽提升到 <strong>7200 Gbps</strong>，理论 TPOT 可压低到约 <strong>0.82 ms</strong>（约 1200 tokens/s）。</p>
<p>注意：67 tokens/s 与 1200 tokens/s 均是忽略计算耗时、网络尾延迟与带宽损耗后的理想上限，但足以说明——<strong>在大规模 MoE 推理中，互联带宽直接卡死了 token 生成速度的天花板</strong>。</p>
</div>
</div>
</aside>
</div>

## 低精度计算累加与通信压缩硬件

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§3.1.1–3.1.2 · 累加精度与量化开销 · p.5、6](figures/04-fp22-accumulation.svg "§3.1.1–3.1.2 · 累加精度与量化开销 · p.5、6")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在计算侧，论文剖析了 Hopper GPU Tensor Core 执行 FP8 矩阵乘时的累加精度瓶颈：Tensor Core 先按最大指数对齐，将 32 个尾数乘积右移后，<strong>仅保留最高的 13 个小数位</strong>做累加，以 <strong>FP22</strong>（1 符号 + 8 指数 + 13 尾数）保存中间结果。</p>
<ol>
<li>固定截断 13 位小数在部分激活分布下会引入明显的精度损失；</li>
<li>为了绕过硬件精度不足而采用的细粒度软件量化，反过来增加了反量化开销。</li>
</ol>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">硬件启示</span>论文呼吁下一代 Tensor Core <strong>提高内部累加精度，或提供可配置的累加精度模式</strong>，从硬件根源减少软件细粒度补偿的代价。</p>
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
<p>除了计算侧的累加精度，<strong>通信侧同样面临精度与带宽的两难</strong>：前面看到，MoE 的 <code>combine</code> 阶段为了保精度不得不退回 BF16，直接让通信量翻倍。为此，论文在通信压缩方向探索了<strong>对数编码格式 LogFMT-nBit</strong>：</p>
<ol>
<li>对非零数值绝对值取对数，求区间 <code>[MIN, MAX]</code>；</li>
<li>将 <code>0</code> 编为 <code>S00…00</code>，<code>MIN</code> 编为 <code>S00…01</code>，<code>MAX</code> 编为 <code>S11…11</code>（<code>S</code> 为符号位）；</li>
<li>步长 <code>step = (MAX − MIN) / (2^(n−1) − 2)</code>（去掉符号位与零编码后剩余的间隔数）；</li>
<li>非零码点 <code>K ≥ 1</code> 对应重建值 <code>exp(MIN + step × (K − 1))</code>，在原始数值域中就近匹配；</li>
<li>解码时按符号位 <code>S</code> 恢复正负即可。</li>
</ol>
<p>在约 7B 模型上模拟 MoE combine 时，LogFMT-8Bit 精度已优于 E4M3/E5M2，10-bit 时接近 BF16；但因纯软件编解码拖慢了通信延迟，最终未在当前硬件上启用。</p>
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
<p>软件编解码太慢，正好引出论文对<strong>硬件原生内联压缩</strong>的期待：</p>
<p><strong>当前流程（无硬件支持）</strong>：GPU 算出数据 → 经 PCIe 原样送给网卡 → 网卡原样发往网络（链路带宽成瓶颈）→ 对端网卡收包交 GPU。</p>
<p><strong>理想未来流程（硬件内联编码）</strong>：GPU 算出数据 → 数据离开 GPU 或进入网卡时由<strong>专用硬件单元</strong>实时做低精度/对数编码 → 网卡以更小体积发包 → 接收端网卡或 GPU 硬件解码还原为计算格式。</p>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">概念边界</span>注意 LogFMT 属于有精度取舍的数值编码，并非无损压缩；它的价值在于用极小硬件代价把 16-bit 通信压成 8–10 bit，而不占用 GPU SM 算力。</p>
</div>
</div>
</aside>
</div>

## 节点限制路由、SM 开销与自适应路由

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§4.3 · Node-Limited Routing · p.7](figures/07-node-limited-routing.svg "§4.3 · Node-Limited Routing · p.7")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在 H800 集群上，机内 NVLink 带宽与跨机 IB 带宽相差 <strong>4 : 1</strong>。为了顺应这层硬件鸿沟，DeepSeek-V3 设计了 <strong>Node-Limited Routing（节点限制路由）</strong>：把专家按节点分组，强制每个 token <strong>最多只路由到 4 台服务器</strong>（每台服务器内可激活多个专家）。</p>
<div class="atp-arrow" aria-hidden="true">↓</div>
<p>这样同一份 token 只需跨慢速 IB 网络向目标服务器<strong>发送一次</strong>，落地后再借快 4 倍的机内 NVLink 分发给机内多个目标 GPU。</p>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">阅读体会</span>这种顺着拓扑带宽落差改路由约束的策略简单、自洽且收益立竿见影——优秀系统研究的功力，往往体现在把硬件不对称性精准量化并反哺到算法约束里。</p>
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
<p>然而，用机内 NVLink 搬运 token 并非没有代价——它需要占用 GPU 的 <strong>SM（流多处理器）</strong> 来处理消息控制与跨卡搬运，从而挤占宝贵的计算资源。</p>
<div class="atp-arrow" aria-hidden="true">↓</div>
<p>因此 DeepSeek 在训练与推理中做了不同取舍：训练阶段用 Node-Limited Routing 换取更高的全局吞吐；在线推理阶段的 EP all-to-all 则彻底交由 <strong>NIC RDMA</strong> 完成，释放 SM 专心算推理（这只是通信路径实现差异，不代表训练不关心延迟或不用 RDMA）。</p>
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
<p>只要通信还压在 GPU SM 上，就难免浪费算力。围绕 scale-up 与 scale-out 融合，论文提出了三点面向未来硬件的架构诉求：</p>
<ul>
<li><strong>统一网络适配器 / 专用通信协处理器</strong>：让专用通信硬件同时承担机间（scale-out）与机内（scale-up）数据交换，把 SM 彻底解放出来专攻矩阵计算；</li>
<li><strong>硬件原生转发、广播与规约</strong>：把集合通信原语直接下沉到互联/网卡硬件，而非靠软件核循环拼装；</li>
<li><strong>硬件同步原语</strong>：面向 AI 突发流量，提供硬件级同步与乱序重排能力。</li>
</ul>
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
<p>为了打满多路径网络带宽，AI 集群越来越依赖 <strong>Adaptive Routing（自适应路由）</strong>，论文讨论了两条主流路线：</p>
<ul>
<li><strong>报文喷洒（Packet Spraying）</strong>：打破“同一条流绑定单一路径”的限制，按逐包粒度将流量均匀洒到所有等价路径上，带宽利用率极高，但几乎必然引入<strong>报文乱序（Out-of-Order）</strong>，倒逼网卡具备高效硬件重排或容忍乱序的能力；</li>
<li><strong>拥塞感知路径选择（Congestion-Aware Path Selection）</strong>：实时感知各路径队列深度与拥塞信号，主动把流量引向最通畅的链路，能降低丢包与尾延迟，但对状态监控和决策机制要求更高。</li>
</ul>
</div>
</div>
</aside>
</div>

## 访存通信语义卸载：把顺序保证放到接收端硬件

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![§6.4 · 访存顺序与 RAR · p.12](figures/11-memory-ordering.svg "§6.4 · 访存顺序与 RAR · p.12")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在基于 load/store 或 RDMA read/write 的单边通信中，发送方写完数据块后、再写通知 flag 之前，为了防止网络乱序导致接收方“先看到 flag、后收到数据”，往往不得不插入显式的 <code>memory fence</code>。</p>
<div class="atp-arrow" aria-hidden="true">↓</div>
<p>这不仅白白多出一次往返延迟（RTT），还会阻塞发送线程后续的在途写操作，拉低吞吐。</p>
</div>
<div class="atp-step">
<p>论文提出的破局思路是引入 <strong>RAR（Remote Acquire/Release，远程获取/释放语义）</strong>，将<strong>访存顺序保证下沉到接收端硬件</strong>：接收端硬件在确认前置数据全部落盘后再对外暴露通知标志，从而让发送端无需苦等 fence 就能连续流水发射。</p>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">延伸联想</span>阅读这一节时曾联想到时间敏感网络（TSN），但两者保证的目标并不相同——TSN 侧重确定性时间调度，这里解决的是多路径/单边访存下的<strong>内存可见性顺序</strong>。</p>
</div>
</div>
</aside>
</div>

## 总结

<p>通篇读完，DeepSeek-V3 给下一代 AI 基础设施指出的底层主线非常清晰：<strong>在超大规模 MoE 时代，网络通信不能再作为“副业”去挤占 GPU 的 SM 算力与显存带宽。</strong> 无论是更高的跨节点带宽上限、网卡内联低精度编码、scale-up/out 统一的通信协处理器，还是支持乱序的自适应路由与接收端硬件访存顺序（RAR），本质上都是在呼吁把通信、压缩与同步原语真正做进硬件数据面——这也恰好说明，AI Infra 与网络硬件协同远未到天花板，还有大量扎实可做的问题。</p>

</div>
