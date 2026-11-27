---
title: 读 Crux：从通信调度到 GPU 利用率
date: 2025-04-22
series: Paper Reading
slug: crux-sigcomm24
description: 从多任务训练的通信争用与 GPU intensity 出发，拆解 SIGCOMM 2024 Crux 的路径选择、优先级分配、交换机队列压缩与仿真证据。
author: Kugai Chen
language: zh-CN
related: mccs-sigcomm24, atp-nsdi21-critical-reading
---

<div class="atp-reading inalloc-reading crux-reading atp-wide-mode" id="atp-reading-root">

<div class="atp-meta-card">
<p class="atp-lede">在共享 GPU 集群里同时跑多个大模型训练任务时，通信链路一旦拥堵，昂贵的 GPU 就会被迫空转等待梯度同步。传统的网络调度只看“谁的流更快传完”，却不管“这条流背后卡住了多少张 GPU”。SIGCOMM 2024 的 <strong>Crux</strong> 用一个极简抽象——<strong>GPU Intensity</strong>——把网络通信调度与集群整体 GPU 利用率直接挂钩。本文沿着问题背景、核心抽象、调度算法与仿真实验完整梳理 Crux 的设计脉络。</p>
<div class="atp-biblio">
  <em class="atp-paper-title">Crux: GPU-Efficient Communication Scheduling for Deep Learning Training</em>
  <span>Jiamin Cao 等 · <strong class="atp-paper-venue">ACM SIGCOMM 2024</strong></span>
  <span class="atp-biblio-links"><a href="https://doi.org/10.1145/3651890.3672239" target="_blank" rel="noreferrer">原论文 ↗</a><a href="https://zhuanlan.zhihu.com/p/1890052891349350143" target="_blank" rel="noreferrer">知乎原文 ↗</a></span>
</div>
<details class="reading-primer">
<summary>30 秒术语速查（非 AI 网络调度读者可展开）</summary>
<ul>
<li><strong>DLT（Distributed Learning Training）</strong>：分布式深度学习训练，流量呈现周期性突发特征（算完一波集中发梯度）。</li>
<li><strong>ECMP（等价多路径路由）</strong>：数据中心默认按流哈希选路，但大模型大象流数量少，极易哈希撞车造成局部链路拥塞。</li>
<li><strong>JCT（Job Completion Time）</strong>：作业完成时间；<strong>CDF</strong>：累积分布函数，用来观察延迟或迭代时间的整体分布。</li>
<li><strong>Clos 拓扑</strong>：数据中心主流多层对称交换网络架构（如叶脊两层 Clos）。</li>
</ul>
</details>
</div>

<div class="atp-toolbar">
  <div class="atp-view-btns">
    <button type="button" class="atp-view-btn" data-view="split" aria-pressed="false">图文对照</button>
    <button type="button" class="atp-view-btn active" data-view="wide" aria-pressed="true">上下阅读</button>
  </div>
</div>

## 背景：为什么大模型训练需要专门的跨作业通信调度？

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 2 · DLT 调度工作的分类 · PDF p.2](figures/01-scheduler-figure2.png "Fig. 2 · DLT 调度工作的分类 · PDF p.2")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在大模型爆发背景下，分布式训练（DLT）的流量呈现出鲜明的<strong>周期性突发</strong>特征，使网络通信调度直接关系到训练时长与算力成本。Fig. 2 将网络视角的 DLT 调度工作划分为两大分支：</p>
<ul>
<li><strong>作业内通信调度（Intra-DLT）</strong>：优化单个训练任务内部多卡之间的通信与计算重叠；</li>
<li><strong>跨作业通信调度（Inter-DLT）</strong>：解决共享集群中多个训练任务互相抢占网络带宽的问题。</li>
</ul>
<p>在跨作业分支中，已有代表方案 CASSINI 仅通过错峰调整单个任务的流量模式，忽略了集群实时网络拓扑与链路拥塞状态。Crux 正是从这一缺口切入。</p>
</div>
</div>
</aside>
</div>

## 问题与动机：通信争用如何吞噬集群 GPU 利用率？

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 7 · 通信争用对 GPT 迭代时间的影响 · PDF p.3](figures/02-iteration-figure7.png "Fig. 7 · 通信争用对 GPT 迭代时间的影响 · PDF p.3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>在阿里云真实集群中，作者观察到一个直接影响算力成本的现象：当 <strong>64 卡 GPT</strong> 与 <strong>16 卡 BERT</strong> 在同一集群并行训练时，GPT 的单次迭代时间从 <code>1.53 s</code> 拉长到 <code>1.70 s</code>（Fig. 7 展示了迭代时间的 CDF 右移），多任务混跑导致集群整体 GPU 利用率比单任务下降了 <strong>9.5%</strong>。</p>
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
<div class="atp-step">
<p>拖慢 GPU 利用率的核心元凶是<strong>通信争用（communication contention）</strong>。如 Fig. 3 所示，争用主要发生在两个层面：</p>
<ul>
<li><strong>跨机网络转发路径</strong>（NIC → ToR → 汇聚交换机）；</li>
<li><strong>主机内部互联链路</strong>（PCIe 或 NVLink）。</li>
</ul>
<p>作者在生产集群中测得，更主要的压力集中在<strong>跨机网络路径</strong>——传统 ECMP 静态哈希极易把多条大象流撞到同一条物理链路上，引发严重的哈希冲突与负载不均。</p>
</div>
</div>
</aside>
</div>

## 核心抽象：用 GPU Intensity 连接网络与算力

<p>为了直观说明“通信调度该优先保谁”，论文在进入数学建模前用 Fig. 8 和 Fig. 9 两张图精准定锚了全文的核心直觉。</p>

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 8 · 相同等待时长，不同等待 GPU 数量 · PDF p.3](figures/04-priority-figure8.png "Fig. 8 · 相同等待时长，不同等待 GPU 数量 · PDF p.3")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>对比 Fig. 8 中的两种调度安排：两种方案下“被阻塞的等待时间段”完全一样，但方案 (a) 导致 <strong>10 张 GPU 同时空等</strong>，而方案 (b) 只让 <strong>1 张 GPU 等待</strong>。</p>
</div>
<div class="atp-step atp-step-Reflect">
<p><span class="atp-tag">核心洞见</span>这说明传统网络指标（单看流等待时长或平均 JCT）无法衡量集群的真实算力浪费。只要把更高网络优先级分配给“单位通信时间能释放更多 GPU 算力”的作业，就能在同样的网络带宽下显著抬高集群总 GPU 利用率。</p>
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
<div class="atp-step">
<p>为了把上述直觉变成可优化的数学目标，论文正式定义了 <strong>GPU Intensity</strong>：<code>I_j = W_j / t_j</code>。</p>
<ul>
<li><code>W_j</code>：作业 j 每次迭代完成的有效计算量；</li>
<li><code>t_j = max_e(M_{j,e} / B_e)</code>：该作业在最慢瓶颈链路上的通信传输时长。</li>
</ul>
<p>如 Fig. 9 所示，把每次通信画成一个宽为传输时长、高为 <code>I_j</code> 的矩形。在<strong>单瓶颈链路模型与足够长的观察窗口</strong>下，论文证明矩形总面积 <code>F_T</code> 与集群完成的总计算量 <code>U_T</code> 渐近等价（§3.2 Theorem 1）——于是“最大化集群 GPU 利用率”就被严谨地转化为了一个可求解的通信调度问题。</p>
</div>
</div>
</aside>
</div>

## 核心机制：从 GPU Intensity 到路径与优先级落地

<p>围绕 <code>GPU Intensity</code> 这一抽象，Crux 设计了一套三步闭环系统（原文 §4–§5）：</p>

<ol>
<li><strong>轻量在线 Profiling（§5）</strong>：新作业启动探测时临时赋予最高网络优先级，排除外部争用干扰；在固定时间窗口内读取 GPU、NIC 与 PCIe 硬件计数器，按迭代统计出 <code>W_j</code> 与 <code>t_j</code>，从而算出该作业的 <code>I_j</code>。</li>
<li><strong>基于 GPU Intensity 的路径选择（PS，§4.1）</strong>：按 <code>I_j</code> 从高到低依次处理各训练作业，贪心地为当前作业挑选集群中负载最轻的候选路径，从源头避开 ECMP 哈希冲突。</li>
<li><strong>优先级分配与队列压缩（PA + Priority Compression，§4.2）</strong>：在共享链路上按 <code>I_j</code> 赋予高优先级；由于商用交换机每个端口仅支持有限个硬件优先级队列（通常 8 个），Crux 进一步设计了优先级压缩算法，把连续分布的 <code>I_j</code> 映射到有限硬件队列中，同时尽量不损调度收益。</li>
</ol>

## 实验验证：消融对比与集群利用率分布

<div class="atp-spread">
<div class="atp-source">
<div class="atp-source-card">

![Fig. 23 · 基线与 Crux 各算法组合 · PDF p.10](figures/06-utilization-figure23.png "Fig. 23 · 基线与 Crux 各算法组合 · PDF p.10")

</div>
</div>
<aside class="atp-notes">
<div class="atp-chain">
<div class="atp-step">
<p>Fig. 23 展示了 §6.3 基于生产轨迹的仿真对比（trace-based simulation），同时拆解了 Crux 的消融组合（PS = 路径选择，PA = 优先级分配，full = 完整版含交换机优先级压缩）：</p>
<ul>
<li>在两层 Clos 拓扑（Fig. 23a）中，Crux-full 将集群 GPU 利用率从基线 Sincronia 的 <strong>39%</strong> 提升至 <strong>62%</strong>（提高 23 个百分点）；</li>
<li>对比不带队列压缩的理想版本 <code>Crux-PS-PA</code> 与完整版 <code>Crux-full</code>，两者在 Fig. 23(a) 均为 <strong>0.62</strong>，在 Fig. 23(b) 分别为 <strong>0.51 vs 0.50</strong>——证明把连续优先级压缩进交换机有限硬件队列后几乎没有精度损失。</li>
</ul>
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
<div class="atp-step">
<p>Fig. 24 在时间轴上展开了两层 Clos 的运行细节：上方曲线为集群实时 GPU 利用率，下方热图分别呈现 <strong>PCIe–NIC、NIC–ToR、ToR–Aggregation</strong> 三层链路承载流量的 GPU Intensity 分布（颜色越深代表 intensity 越高，白色代表链路空闲）。可以看到，Crux 持续让高 intensity 的通信优先走通畅路径，使算力密度最高的作业尽量少等网络。</p>
</div>
</div>
</aside>
</div>

## 总结

<p>Crux 的漂亮之处在于抓住了 AI 集群网络与传统通用数据中心网络的根本差异：<strong>网络调度的终极目标不再是公平分带宽，而是最大化昂贵 GPU 的有效计算产出。</strong> 通过提出 <code>GPU Intensity</code> 抽象，再以“Profiling 测算 → 贪心路径选择（PS）→ 优先级分配与交换机队列压缩（PA）”三步落地，Crux 在两层 Clos 仿真中相对 Sincronia 将 GPU 利用率从 39% 推升至 62%。如果你对云商如何进一步把集合通信改造成统一托管服务感兴趣，可以结合阅读同届 SIGCOMM 2024 的 <a href="../mccs-sigcomm24/">MCCS 精读</a>。</p>

</div>
