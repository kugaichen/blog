---
title: Ensō：从 packet buffer 到流式 NIC 接口
date: 2024-05-28
series: Paper Reading
slug: enso-osdi23
description: 用“拆信封”类比和 6 段原理动画，沿着数据重组、缓存局部性与描述符开销，理解 OSDI 2023 Best Paper Ensō 如何重做 NIC 与应用之间的流式通信接口。
author: Kugai Chen
language: zh-CN
related: deepseek-v3-isca25, hardware-domain-specific-design-2022-2026
---

<div class="atp-reading enso-reading atp-wide-mode" id="atp-reading-root">
<div class="atp-meta-card">
<p class="atp-lede">想象你收到一大摞信件：如果有人提前替你拆开信封并按主题归好类，你读起来会快得多。今天的智能网卡（SmartNIC）已经在硬件里替 CPU “拆信”，但网卡与软件之间的通信接口却仍假设数据必须装在一个个固定大小的“信封”（<code>packet buffer</code>）里逐个递送。OSDI 2023 最佳论文 <strong>Ensō</strong> 决定重做这层接口——把按包传递的缓冲区改为<strong>直接存放数据的连续流（streaming pipe）</strong>，一举化解数据重组、缓存局部性与描述符开销三大瓶颈。</p>
<div class="atp-biblio">
<em class="atp-paper-title">Ensō: A Streaming Interface for NIC-Application Communication</em>
<span>Hugo Sadok、Nirav Atre 等 · <strong class="atp-paper-venue">USENIX OSDI 2023 (Best Paper &amp; Distinguished Artifact)</strong></span>
<span class="atp-biblio-links"><a href="https://www.usenix.org/conference/osdi23/presentation/sadok" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://enso.cs.cmu.edu/" target="_blank" rel="noreferrer">开源项目 ↗</a><a href="https://www.cs.cmu.edu/news/2023/enso" target="_blank" rel="noreferrer">CMU 报道 ↗</a></span>
</div>
<details class="reading-primer">
<summary>30 秒术语速查（非底层网络读者可展开）</summary>
<ul>
<li><strong>NIC / SmartNIC</strong>：网卡 / 智能网卡；后者带有 FPGA 或专用核，可替 CPU 分担协议栈或应用卸载。</li>
<li><strong>Kernel Bypass（内核旁路，如 DPDK）</strong>：应用程序绕过操作系统内核，直接在用户态与网卡收发数据以追求低延迟和高吞吐。</li>
<li><strong>Descriptor（描述符）与 Ring Buffer</strong>：传统网卡与 CPU 交接的“提货单”与环形队列；每收发一个包，都要先交换指向缓冲区的描述符元数据。</li>
<li><strong>DMA / MMIO</strong>：DMA 让网卡不经 CPU 直接读写主机内存；MMIO 是 CPU 写网卡寄存器以通知其干活的方式。</li>
<li><strong>Mpps / Goodput</strong>：Mpps 指每秒百万数据包；Goodput 指扣除协议头和描述符元数据后，真正用于有效负载的带宽。</li>
</ul>
</details>
</div>
<div class="atp-toolbar"><div class="atp-view-btns">
<button type="button" class="atp-view-btn" data-view="split" aria-pressed="false">图文对照</button>
<button type="button" class="atp-view-btn active" data-view="wide" aria-pressed="true">上下阅读</button>
</div></div>

## 背景：两端都在狂奔，为什么中间接口掉队了？

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![高性能网络技术的两种趋势与瓶颈](figures/ppt-03-background.png "两端的优化与中间接口 · 原 PPT 3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>过去十年，高性能主机网络在软硬件两端同时演进：</p>
<ul>
<li><strong>硬件端</strong>：网卡 / SmartNIC 对协议与应用的卸载能力越来越强，链路带宽也从 10 Gbps 迈向 100 Gbps 乃至更高。</li>
<li><strong>软件端</strong>：为了避开内核协议栈开销，DPDK、mTCP、netmap 等用户态内核旁路方案（以及内核中的快速路径 XDP）已经非常成熟，并广泛通过<strong>批量 I/O</strong>分摊单次收发成本。</li>
</ul>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">核心类比</span>两端都在提速，却意外暴露出“中间平面”的瓶颈——就像两座蓄水池越建越大、进水越流越快，<strong>中间的连接管道</strong>却还停留在几十年前的口径。</p>
<p>这条管道就是 NIC 与 CPU 之间的通信接口。传统接口称为 <strong>packetized interface（分组化接口）</strong>，其核心特征是只支持<strong>固定大小的独立 buffer</strong>（例如 Linux 常见的 1536 B 或 DPDK 的 2 kB）。哪怕软硬件两端都支持高层卸载和批量处理，数据过关时依然要被强行拆回一个个小包。</p>
</div>
</div>
</aside>
</div>

## 现状：传统分组接口的三大瓶颈

### 基线机制：每个 packet 对应一个独立 buffer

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
<div class="atp-step">
<p>在分组化接口中，CPU 软件必须预先在内存里准备大量固定大小的独立 buffer，并通过 <strong>descriptor（描述符）</strong>把空闲 buffer 的地址交给网卡。网卡收到网络数据包后，再按描述符指示将每个包逐一 DMA 写入对应 buffer。</p>
<p>这套接口足以支撑基本收发，但标称“100 Gbps 网卡”并不代表任意应用、任意包长都能跑满线速。下面三个问题全部源自接口抽象本身。</p>
</div>
</div>
</aside>
</div>

### 问题 1：完整 message 被迫拆分与二次重组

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
<div class="atp-step">
<p>在高层应用场景中，SmartNIC 的硬件卸载往往已经能识别并处理完整的 <code>message</code>（例如一条 RPC 消息），而消息长度远大于单个 packet buffer：</p>
<ol class="enso-steps">
<li>分组化接口依然强制要求按固定大小的独立 buffer 交付，网卡只能把完整 message 再拆成多个 packet，分别写进 CPU 指定的分散 buffer；</li>
<li>等所有分片收齐后，<strong>CPU 还得再花一次拷贝开销，把这些 packet 重新拼回完整的 message</strong>。</li>
</ol>
<p>本来硬件已经整好的数据，过一次接口被强行拆散又在软件侧重拼，平白浪费了带宽与 CPU 周期。</p>
</div>
</div>
</aside>
</div>

### 问题 2：分散的 buffer 拖垮 CPU 缓存局部性

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![分散的 packet buffer 与缓存访问](figures/ppt-06-scattered.png "分散 buffer 的访问成本 · 原 PPT 6")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>独立的 packet buffer 在主存中往往是 <strong>scattered buffer（地址不连续）</strong>。当 CPU 连续读取多个数据包或重组消息时，访存地址到处跳转：</p>
<ul>
<li>CPU 各级 Cache 的空间局部性大幅下降，命中率走低；</li>
<li>硬件预取器（Prefetcher）依赖连续可预测的访存模式，在零散 buffer 上几乎无法发挥作用。</li>
</ul>
<p>对访存密集型的网络服务而言，这种隐形性能损耗尤为明显。</p>
</div>
</div>
</aside>
</div>

### 问题 3：逐包 descriptor 交换吃掉大量 PCIe 与 CPU 开销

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
<div class="atp-step">
<p>为了量化接口本身的开销，作者用 100 Gb Intel E810 网卡 + DPDK 设计了一组极简 ping/pong 实验（单核 3.1 GHz，应用收到包后仅修改 payload 中的 1 个字节就原样发回）：</p>
<ol class="enso-steps">
<li>CPU 与 NIC 通过 <strong>Ring Buffer</strong> 同步，里面放的不是数据本身，而是指向各个 buffer 的描述符；</li>
<li>在 NIC 交付数据包之前，CPU 必须先往 RX descriptor ring 填入空闲描述符供 NIC 读取；</li>
<li>NIC 将数据包 DMA 写入目标 buffer 后，还要再写回更新后的描述符（携带包长等元数据）。</li>
</ol>
<p>即使每个包只改一个字节，单核最高吞吐也仅约 <strong>40 Gbps</strong>，远低于 100 Gbps 线速。</p>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">数据边界核对</span>Fig. 2 中最醒目的两个证据分别是：<strong>L2 cache miss ratio 达到 55%</strong>，以及小包场景下<strong>高达 39% 的 PCIe 读带宽被元数据（descriptor）吃掉</strong>。注意这两个数字分别来自对应的缓存层级和小包负载，不应笼统外推到所有缓存层级或大包场景。</p>
</div>
</div>
</aside>
</div>

## 动机：用连续的 Ensō Pipe 取代分组接口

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
<div class="atp-step">
<p>问题的根源在于接口抽象与现代软硬件能力错配。Ensō 提出用 <strong>Ensō pipe（流式管道抽象）</strong>直接替换传统分组化接口：</p>
<ul>
<li>不再为每个到达的数据包单独分配固定大小的 buffer；</li>
<li>而是在预先分配并映射好的环形内存管道里<strong>连续存放数据</strong>，天然支持任意大小的连续数据块，省去强制分包/重组拷贝以及逐包描述符交换。</li>
</ul>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">一句话本质</span><strong>从“装描述符（descriptor）的环形队列”，变成“直接装数据（data）的环形队列”。</strong> 同一条 Ensō pipe 既能承载 raw packets，也能承载完整 messages 或 TCP 字节流，具体格式由应用与 NIC 卸载共同决定（单次可用数据长度仍受 pipe 总容量约束）。</p>
</div>
</div>
</aside>
</div>

## 通信与同步：没有描述符后，软硬件怎么对齐进度？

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
<div class="atp-step">
<p>彻底抛弃逐包 descriptor 之后，NIC 和 CPU 如何知道“新数据写到了哪里、旧数据释放到了哪里”？</p>
<p><strong>核心设计是“通知与数据分离”。</strong> Ensō 引入独立的 <strong>notification buffer</strong>，配合两条通知机制：</p>
<ul>
<li><strong>Reactive Notifications（响应式通知）</strong>：一条 RX notification 就能批量报告同一条 pipe 中多块连续新数据，携带 <code>pipe ID</code>、最新的 <code>TailNIC</code> 与有效标志；单个线程只需轮询一个 notification buffer，就能同时照看多条 pipe。</li>
<li><strong>Notification Prefetching（通知预取）</strong>：允许软件在处理当前 pipe 时提前向 NIC 请求下一条 pipe 的状态更新，隐藏一次 PCIe 往返延迟。</li>
</ul>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">直觉理解</span>可以把每条 Ensō pipe 想象成一场<strong>指针追赶</strong>：NIC 负责写入数据并向前推 <code>TailNIC</code>，CPU 负责消费数据并用 MMIO 向前推 <code>HeadSW</code>。通知的节奏自动跟随消费速度——忙时自动合并成大批量，闲时立刻上报保低延迟。</p>
</div>
</div>
</aside>
</div>

## 软硬件具体实现

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![软硬件实现](figures/ppt-12-implementation.png "FPGA、用户态库与内核模块 · 原 PPT 12")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>Ensō 同时实现了完整的软硬件栈：</p>
<ul>
<li><strong>硬件端</strong>：在 FPGA SmartNIC（Intel Stratix 10 MX）上实现流式收发数据面；</li>
<li><strong>软件端</strong>：由用户态库（userspace library）与内核模块（kernel module）组成。应用通过用户态库申请新的 pipe 与 notification buffer，内核只负责权限校验、内存分配与地址映射（数据面完全旁路内核）。</li>
</ul>
<p>通常每个工作线程独占一个 notification buffer 并管理多条 pipe；RX 与 TX 既可以分开分配，也可以映射到同一片内存区域，让应用原地修改数据后直接回发（零拷贝）。</p>
</div>
</div>
</aside>
</div>

### RX pipes：接收数据面与状态机

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![RX pipes 实现](figures/08-rx-datapath.png "NIC RX datapath · Fig. 6 · p.1012")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<ol class="enso-steps">
<li><strong>状态维护</strong>：<code>RX Ensō Pipe Manager</code> 保存每条 pipe 的物理基址、<code>HeadSW</code>、<code>TailNIC</code>、绑定的 notification buffer ID 以及通知状态标志 <code>status</code>。Fig. 6 中并排画出的多个 Pipe Manager 用于并行处理不同 pipe 的状态更新。</li>
<li><strong>数据写入</strong>：数据包到达 RX 通路时携带对应的 <code>pipe ID</code> 与数据长度。Manager 检查剩余空间并按字节推进 <code>TailNIC</code>，数据本体则进入 Data FIFO，由 DMA Engine 顺序写入主机内存。</li>
<li><strong>按需发通知</strong>：当满足 reactive notification 触发条件时，Pipe Manager 将 notification buffer ID 与更新标志交给 <code>RX Notification Buffer Manager</code>，由后者发起通知 DMA（每个请求耗 1 个硬件周期，需发送通知时再多 1 个周期）。</li>
</ol>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">细节澄清</span>连续存放数据的是<strong>每条 pipe 各自的 ring buffer</strong>；多条 pipe 可以共享同一个 notification buffer，但它们并不会按 ID 拼成同一片连续内存空间。每条 RX pipe 内部始终是 <code>HeadSW</code> 追赶 <code>TailNIC</code>。</p>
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
<p>Fig. 5 给出了每条 RX pipe 独立维护的 <code>status</code> 状态转换规则（注意是单条 pipe 局部状态，不是全局条件）：</p>
<ul>
<li><strong>新数据到达且 <code>status = 0</code></strong>：立即发送 notification，并置 <code>status = 1</code>（表示“已通知软件，等待软件来取”）。</li>
<li><strong>软件更新 <code>HeadSW</code> 后若等于 <code>TailNIC</code></strong>：说明软件已经追上网卡、<strong>pipe 已空</strong>，直接将 <code>status</code> 清零，不发多余通知。</li>
<li><strong>软件更新 <code>HeadSW</code> 后若仍落后于 <code>TailNIC</code></strong>：说明期间又有软件未知的新数据到达，立即发一条携带最新 <code>TailNIC</code> 的 notification。</li>
</ul>
<p>另外注意：软件消费通知后推进的是 <code>NotificationHeadSW</code>，它与释放 pipe 数据的 <code>HeadSW</code> 是两套独立指针。</p>
</div>
</div>
</aside>
</div>

### TX pipes：发送数据面与配置路径

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

<figure class="enso-motion">
<video controls playsinline preload="metadata" poster="media/06-tx-poster.png" aria-label="TX 请求与完成过程">
<source src="media/06-tx.mp4" type="video/mp4">
</video>
<figcaption>TX 请求与完成 · 原始演示（机制核对见右侧）</figcaption>
</figure>

</div>
<div class="atp-source-card">

![TX pipes 实现](figures/11-tx-datapath.png "NIC TX datapath 与配置路径 · Fig. 7 · p.1012")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<ol class="enso-steps">
<li><strong>提交发送请求</strong>：CPU 把待发数据放入 TX pipe，在 TX notification buffer 中写入发送通知，再通过 MMIO 推进 <code>NotificationTailSW</code>。网卡侧的 <code>TX Notification Buffer Manager</code> 发起 DMA 读回这条通知并送入 Notification FIFO。</li>
<li><strong>拉取数据与跟踪</strong>：Manager 解析通知后，经 DMA 读取对应 TX pipe 的数据进入 Data FIFO。整个发送过程中，<code>Completion Monitor</code> 按待发送字节数跟踪请求进度（不会在收到请求时重新分配 pipe）。</li>
<li><strong>原地覆写完成通知</strong>：数据发出后，Completion Monitor 通过 DMA 把 TX completion 写回主机内存——直接覆盖原发送通知并翻转完成标志位，软件轮询即可获知发送完毕。</li>
</ol>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">细节纠偏</span>Fig. 7 中的 <strong>Configuration FIFO 属于控制配置路径</strong>，用于接收建链或流表配置等控制通知（例如新建 pipe 时配置 NIC flow table），并不是每次 TX 完成后用于清除 status 的数据通路。</p>
</div>
</div>
</aside>
</div>

## 实验验证：单核线速、缓存命中与 PCIe Goodput

<p>测试平台采用 3.1 GHz Intel Core i9-9960X 主机与 PCIe 3.0 总线；Ensō 运行在 Intel Stratix 10 MX FPGA 网卡上，基线为商用 100 Gb Intel E810 网卡 + DPDK。下面聚焦原文三组核心微基准。</p>

### 实验 1：原始包处理速率（零丢包吞吐）

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![不同核场景下Enso和DPDK对于包处理速度的对比实验](figures/12-echo-rate.png "Raw packet rate · Fig. 8 · p.1013")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>实验设计</strong>：CPU 收到 64 B 小包后修改 1 字节 payload 再原样回发，对比 Ensō 与 DPDK（E810）在不同 CPU 核数下的<strong>零丢包吞吐（Mpps）</strong>，虚线为 100 GbE 线速上限（148.8 Mpps）。</p>
<p><strong>核心结果</strong>：<strong>Ensō 仅凭单核就跑满 100 Gbps 线速</strong>；而 DPDK 在 1–2 核时随核数提升，但超过 2 核后，由于大量 PCIe 带宽被描述符元数据挤占、引发丢包，可维持的零丢包吞吐反而一路走低。</p>
</div>
</div>
</aside>
</div>

### 实验 2：连续内存布局对 CPU Cache 的收益

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![不同端系统下的多级cache命中丢失率](figures/13-cache-table.png "缓存访问与吞吐对比 · Table 1 · p.1014")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>实验设计</strong>：CPU 收到包后修改 payload 但不再回发。为了剥离“连续布局”本身的贡献，作者特意构造了一个反照版本 <strong>Chaotic Ensō</strong>（沿用 Ensō 接口，但人为把相邻数据在内存里打散间隔存放），与标准 Ensō 和 E810 + DPDK 三方对比。</p>
<ul class="enso-steps">
<li><strong>Ensō（100.0 Gbps）</strong>：L1d 与 L2 cache miss rate 均最低，缓存访问最干净；</li>
<li><strong>Chaotic Ensō（38.0 Gbps）</strong>：一旦失去连续布局，L1 miss 率飙升，迫使 CPU 频繁穿透到 L2，吞吐直接腰斩以上，反证了连续内存对硬件预取的决定性价值；</li>
<li><strong>E810 + DPDK（41.1 Gbps）</strong>：既要面对零散 buffer，又要额外逐包访问描述符，总缓存访问次数最多。</li>
</ul>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">读表注意</span>Table 1 的 miss/total 是各自在零丢包吞吐下 10 次运行（每次 10 秒）的均值，三者处理的总包量并不相同；此外三者的 LLC（末级缓存）miss 都很低，因此结论应准确表述为“L1d / L2 局部性显著更优”，而非泛化到所有缓存层级。</p>
</div>
</div>
</aside>
</div>

### 实验 3：PCIe 总带宽与有效 Goodput

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Enso和DPDK用于包传输的读写带宽](figures/14-pcie-bandwidth.png "PCIe 带宽利用率与 Goodput · Fig. 10 · p.1015")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p><strong>实验设计</strong>：外部发包机以 100 Gbps 线速持续灌包（本实验<strong>允许丢包</strong>），分别测量柱状图所示的<strong>总 PCIe 带宽</strong>与折线所示的<strong>有效 Goodput</strong>（仅计入真实 packet 数据，剔除描述符等元数据；RD 指主机内存 → NIC，WR 指 NIC → 主机内存）。</p>
<ul>
<li><strong>单核时</strong>：DPDK 受限于 CPU 处理速度，主机空闲 buffer 供应不及导致丢包，总带宽与 Goodput 双低；</li>
<li><strong>多核时</strong>：超过 2 核后，E810 的 PCIe 读带宽飙到 <strong>84.1 Gbps</strong>（逼近 PCIe Gen3 ×16 64 B 传输理论极限 85 Gbps），但其中<strong>高达 39% 被元数据吞噬</strong>，Goodput 始终上不去；</li>
<li><strong>Ensō</strong>：元数据开销压到 <strong>&lt; 1.2%</strong>，单核即可逼近 64 B 包在 100 GbE 下的 PCIe Goodput 理论上限（扣除每包 20 B 链路开销后约 76.19 Gbps）。</li>
</ul>
</div>
</div>
</aside>
</div>

## 阅读感受与后记

<p>最初选读 Ensō 是为了课程汇报——一方面因为对三作 Zhipeng Zhao（Pigasus 一作）的工作一直有好感，另一方面这篇由 CMU、NYU、微软与 Intel 合作的论文同时拿下了 OSDI 2023 Best Paper 与 Distinguished Artifact Award，开源和工程扎实度都令人叹服。</p>

<p>精读下来最大的感触是：Ensō 乍看 idea 极其朴素——把“装描述符的 ring”换成“直接装数据的连续 pipe”——但一旦真正动手在软硬件边界重划接口，就会牵一发而动全身：内存局部性、批量与延迟的动态平衡（reactive notifications + prefetching）、FPGA 多管线并行状态机与零拷贝原位回发，每一处都藏着深厚的系统功底。</p>

<p>正如一作 Hugo Sadok 在接受 CMU 采访时所打的那个经典比喻：</p>

<blockquote><p>&quot;When you receive a bunch of letters, it is faster to read through them if someone has opened all of the envelopes and sorted the letters for you first,&quot; said Hugo Sadok, a Ph.D. student in the Computer Science Department (CSD) and Ensō&#x27;s lead researcher. Although SmartNICs were figuratively opening the letters for the CPU, the software interface that allows the CPU to access data arriving from the network hardware still assumed that it was in envelopes — or packetized.</p></blockquote>

</div>
