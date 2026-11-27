---
title: 2022–2026 顶会中的网络领域定制硬件设计逻辑整理
date: 2026-09-21
series: Chip Design
slug: hardware-domain-specific-design-2022-2026
description: 从 12 篇 NSDI / SIGCOMM / OSDI / ASPLOS / HPCA 代表作中提炼网络定制硬件的共性设计逻辑链、画图范式与四层实验证据边界。
author: Kugai Chen
language: zh-CN
tocDepth: 2
related: queue-id-hardware-cost, enso-osdi23
---

# 2022–2026 顶会中的网络领域定制硬件设计逻辑整理

> 这篇文章系统梳理了 2022–2026 年间发表在 NSDI、SIGCOMM、OSDI、ASPLOS 与 HPCA 的 **12 篇网络领域定制硬件代表作**，覆盖智能网卡（SmartNIC / RNIC）、可编程交换数据面以及专用调度/加速核。与一般的论文摘抄不同，本文重点回答三个对研究者和硬件工程师都可复用的问题：**① 如何把“系统慢”追问成具体的硬件资源错配；② 哪些架构原则能在图里一眼看见模块边界与数据流；③ 实测、综合与芯片估算的证据边界在哪里。** 建议先读第 1 章的跨论文共性规律，再按索引跳转查具体案例。

## 1. 跨论文总纲：一条可复用的硬件设计逻辑链

如果你只打算花 5 分钟吸收这 12 篇顶会的核心方法论，下面四步就是贯穿所有高分硬件系统论文的底层骨架。

### 1.1 从“系统慢”继续追问到“哪一种硬件资源不匹配”

这些论文的动机从来不是泛泛地说“CPU 太慢”，而是精准定位**目标速率/规模**与**硬件容量/访问次数/数据移动**之间的数量级缺口：

| 表面问题 | 被定位出的硬件根因 | 代表论文 |
|---|---|---|
| 推理延迟高 | PCIe 搬运、batching 与模型表示不适合位级硬件 | N3IC |
| 交换机状态放不下 | SRAM 容量/插入速率与 connection table 规模不匹配 | Tiara |
| 数据面不会做 ML | MAT/VLIW 缺少规则乘加与 loop，外接又增加延迟 | Taurus |
| 多租户互相干扰 | 空间数据流资源缺少 module-aware partition/overlay | Menshen |
| QP 多时吞吐坍塌 | WQE/QPC/bitmap/reorder 状态挤占片上 SRAM | SRNIC |
| 集合通信难演进 | schedule 经常变，数据移动 primitive 相对稳定 | ACCL+ |
| RoCE 组播失效 | one-to-one QP 状态与 many-to-one 反馈不匹配 | Cepheus |
| pipeline / RTC 二选一 | 固定资源比例与应用计算/状态比例不匹配 | OptimusPrime |
| 限速器不够快 | 每次全 flow 排序却只发送一个 packet | Tassel |
| RPC 卸载仍慢 | 大量小 PCIe DMA、错误的数据/计算放置位置 | RpcNIC |
| 优先级堆不能每拍入队 | 相邻 pop/push 存在跨操作数据依赖 | ClubHeap |
| 开源 RoCE 难扩展 | 协议状态、重传、CRC 与 offload 接口强耦合 | BALBOA |

### 1.2 设计原则通常来自四类“不对称性”

好的设计原则不是“高性能、低开销、可扩展”这类空口号，而是能**直接约束模块边界**的取舍句，大多源自四类不对称性：

1. **常见路径 vs 罕见路径**：SRNIC 把顺序包留给硬件、乱序元数据放回软件；Tiara 把 fast path 与 slow path 严格拆分。
2. **稳定机制 vs 经常变化的策略**：ACCL+ 用固件跑可变 schedule、用并行硬件跑稳定数据搬运；BALBOA 用标准 stream 接口加可替换 offload slot。
3. **大规模低频对象 vs 小规模高频对象**：Tassel 把调度拆成 flow/packet 两级；ClubHeap 采用浅层独占、深层共享内存。
4. **数据所在位置 vs 计算所在位置**：RpcNIC 按 memory affinity 切分 CPU 拷贝与 NIC 编码；Tiara 按 HBM / ASIC / x86 原生长项分工。

> 示范写法：**只有顺序 common path 在 NIC 内全硬件执行；所有需要大 bitmap 的异常状态驻留 host memory，通过有界 metadata queue 交互。**

### 1.3 每条原则必须能在图中找到对应模块与路径

画架构图之前，建议先对照下面这张“原则 → 图实体 → 验证实验”的映射表自检：

| 设计原则 | 图中应清晰出现的实体 | 对应验证实验 |
|---|---|---|
| 控制/数据分离 | 两种颜色、独立 queue/interface、合流点 | 吞吐 + 控制切换/算法更新开销 |
| fast / slow path | 明确分叉条件、slow-path queue、返回路径 | common-case 时延 + 丢包/异常比例测试 |
| 状态外置/分层 | SRAM / HBM / host memory、cache/table、DMA | 容量账本 + hit rate / PCIe 带宽开销 |
| 并行/流水 | stage 边界、寄存器、lane、每周期操作 | 频率、Mpps、关键路径或 CPR |
| 模块复用 | 共享 datapath、mode-specific 控制、互连 | 面积/资源增量 + 多 workload 表现 |
| 可扩展接口 | adapter / slot、标准 stream、命令/应答 | 插入新协议或新 kernel 的额外资源成本 |

### 1.4 实验应形成四层证据金字塔

1. **单模块微基准**：lookup、DMA、sort、CRC、executor latency；
2. **整条 datapath**：Gb/s、Mpps、端到端 latency、丢包与乱序鲁棒性；
3. **资源和能效**：LUT/FF/BRAM/DSP、ASIC mm²、功耗，并明确区分板级实测与工具综合/估算；
4. **应用闭环与消融**：用反事实对比（P4 vs native BNN、pure pipeline vs transformable、one-shot DMA vs 逐字段）把性能收益准确归因到具体硬件机制。


## 2. 12 篇代表作快速索引（按正文顺序）

| 论文（会议） | 设备与核心问题 | 一句话核心机制 | 关键硬件证据 |
|---|---|---|---|
| **N3IC**（NSDI '22） | SmartNIC 逐包 BNN 推理 | 选与位级硬件匹配的 BNN，拆为 XOR/popcount/sign 三级流水 | 40G；时延降 10–100×；native 增 LUT 仅 2.6k |
| **Tiara**（NSDI '22） | 异构有状态 L4 负载均衡 | 按带宽/容量/控制将任务映射到 Tofino + FPGA/HBM + x86 | 1.6 Tb/s、80M flows、1.8M CPS |
| **Taurus**（ASPLOS '22） | 交换机数据面逐包 ML | 用受限 MapReduce/SIMD block 填补 MAT/VLIW 表达缺口 | 1 GPkt/s；整芯片面积 +3.8%、功耗 +2.8%（综合） |
| **Menshen**（NSDI '22） | 多租户 P4 流水线隔离 | 可切资源 partition，不可切资源 overlay，VID 贯穿全流水 | 100G；FPGA LUT 额外 0.15%–0.65% |
| **SRNIC**（NSDI '23） | 大规模连接与有损 RDMA NIC | 做状态容量账本，用 host memory 与无缓存调度逐项消表 | 10K QP、97 Gb/s、3.3 μs、4.4 MB SRAM |
| **ACCL+**（OSDI '24） | FPGA 集合通信引擎 | 常变 schedule 放微控制器，稳定高速数据搬运做并行硬件 | 95 Gb/s；CCLO LUT 12.1%、BRAM 5.7% |
| **Cepheus**（HPCA '24） | RoCE 组播网络加速器 | 保持商用 RNIC 不变，在网络内做连接桥接、复制与 ACK 聚合 | 4×100G pipeline；总 LUT 4.8% |
| **OptimusPrime**（SIGCOMM '24） | 可变形交换数据面 | 复用 pipeline/RTC 公共 datapath，用三环互连动态变形 | 45 nm 面积 +5.38%；聚合吞吐最高 1.5× |
| **Tassel**（SIGCOMM '24） | RNIC 精确限速器 | 大规模 flow 粗调度 + 小规模 imminent packet 精排序 | 125 Mpps、16K flows；ALM 4.4% |
| **RpcNIC**（HPCA '25） | PCIe SmartNIC RPC 卸载 | 计算跟着数据位置走，将小 PCIe 访存合并为 one-shot DMA | 端到端吞吐 2.6×；LUT 13% |
| **ClubHeap**（NSDI '25） | 可编程调度 PIFO 优先级堆 | 用 cluster 不变量消除跨操作依赖，实现每拍入队流水 | 约 200 Mpps；45 nm 面积为 BBQ 的 17.7% |
| **RoCE BALBOA**（OSDI '26） | 模块化 100G RoCEv2 FPGA 栈 | 拆为标准 stream 模块 + 可替换 offload slot，双口 BRAM 解耦 | 100G 互操作；基础栈 3.4% LUT、1.745 W（估算） |


## 3. N3IC：用二值神经网络把流量分析放进网卡

- **论文**：*Re-architecting Traffic Analysis with Neural Network Interface Cards*（NSDI 2022，[会议页](https://www.usenix.org/conference/nsdi22/presentation/siracusano) ｜ [PDF](https://www.usenix.org/system/files/nsdi22-paper-siracusano.pdf)）
- **一句话核心**：先选与位级硬件天然匹配的二值神经网络（BNN），再把每一层拆成 XOR / popcount / sign 三级流水，绕开昂贵的 PCIe 搬运与浮点乘加。

### 3.1 设计逻辑链

- **设计需求**：NIC 已能提取流量特征，但若把推理留在 CPU，仍需跨 PCIe 搬运数据并依赖 batching。原文 CPU 基线在 0.2M flows/s 时延迟约 42 μs，升到 1M flows/s 时飙升至超过 800 μs；而 NIC 数据面要求线速、确定性低时延与极小片上状态。
- **设计原则**：选用权重与激活均为 1-bit 的 Binary Neural Network（BNN），将乘加退化为 XNOR/XOR、popcount 与 sign；权重驻留片上 BRAM；同一模型可编译到 micro-C / P4，也可直接落到 native HDL 原语。
- **硬件实现**：离线完成量化、模型搜索与目标编译；在线将特征提取、网络功能与 BNN 推理整合在同一 NIC 数据面。Native BNN executor 由多层 block 级联，每个 block 清晰分为取权重/XOR、并行 popcount、累加/sign 三级流水。
- **实验闭环（实测）**：达到 40 Gb/s 线速；相对软件分类器吞吐提升 1.5–7×、时延降 10–100×。P95 延迟分别为 NFP 42 μs、P4 2 μs、native FPGA **0.5 μs**。基础特征提取占 50.0k LUT / 258 BRAM，加入 native BNN 后仅增至 52.6k LUT / 275 BRAM（而 P4 版本高达 145.1k LUT / 582 BRAM）。

### 3.2 图解赏析：产物逐级变形与可执行三级流水

![N3IC Fig.1：离线模型生成与在线 NIC 推理](figures/hardware_design_papers/n3ic_fig1_overview.png)

Fig.1（p.3）纵向切分为离线编译与在线数据面，最值得借鉴的是**把“中间产物如何逐级变形”画出来**（dataset → binarized dataset → model description → target program → NIC pipeline），而不是画一个模糊的“compiler”黑盒。

![N3IC Fig.11：BNN Executor 硬件模块](figures/hardware_design_papers/n3ic_fig11_bnn_executor.png)

Fig.11（p.9）兼顾网络层级联与单层内部三级流水，一眼可见四件事：**状态存在哪里、组合运算在哪里、stage 在哪里切开、位宽 `n/m` 如何变化**。

### 3.3 证据边界与可借鉴点

N3IC 的精髓在于“算法表示向硬件位级原语妥协”，再通过“CPU 批处理瓶颈 → BNN 选型 → 三级 executor → native vs P4 资源对照”形成严密因果链。


## 4. Tiara：三级异构有状态四层负载均衡

- **论文**：*A Scalable and Efficient Hardware Acceleration Architecture for Stateful Layer-4 Load Balancing*（NSDI 2022，[会议页](https://www.usenix.org/conference/nsdi22/presentation/zeng) ｜ [PDF](https://www.usenix.org/system/files/nsdi22-paper-zeng.pdf)）
- **一句话核心**：不强求单器件包办所有事，按带宽、容量、控制复杂度把 LB 拆到 Tofino 交换机、FPGA+HBM 与 x86 服务器三层。

### 4.1 设计逻辑链

- **设计需求**：边界负载均衡目标超过 1 Tb/s、10M 并发连接与 1M CPS。仅 10M 条（每条约 64 B）连接表就占约 640 MB，远超交换芯片 50–100 MB 的片上 SRAM，且交换机表项插入远慢于目标 CPS。
- **设计原则**：按瓶颈属性分工——高吞吐、少状态的封装/解封装放 Tofino；大容量、高随机访存的查表与连接管理放 FPGA+HBM；低频 slow path 与完整控制状态留给 x86；跨层只传递最小必要 metadata。
- **硬件实现**：构建 T-switch / T-NIC / T-server 三级架构。T-NIC 内由多个 SMux 与 HBM OCT 承担快路径；OCT 采用定长 hash chaining，将表宽直接映射到并行 HBM channel pair，并配无锁卸载引擎与访问 bitmap 完成增删与老化。
- **实验闭环（实测）**：单 T-NIC 达 200 Gb/s、10M flows、< 4 μs；8 卡扩展至 **1.6 Tb/s、80M flows、1.8M CPS**。16M×2 HBM hash 约 97.15 Gb/s/port，单卸载引擎 6.8M ops/s。相对纯软件 SMux，受控延迟下吞吐高 42.1×、P99 低 25×；同目标吞吐部署下成本/能耗/空间效率分别高 17.4× / 12.8× / 16.8×。

### 4.2 图解赏析：异构路径颜色与 HBM 并行映射

![Tiara Fig.4：三级异构负载均衡架构](figures/hardware_design_papers/tiara_fig4_architecture.png)

Fig.4（p.5）用红/蓝实线标出快路径、虚线标出慢路径，并在每个器件下方注明延迟数量级，直观回答“哪类包在哪次查表后分叉、状态归谁所有”。

![Tiara Fig.5：固定长度 hash chaining 与 HBM channel pair](figures/hardware_design_papers/tiara_fig5_hash_chaining.png)

Fig.5（p.7）把逻辑数据结构（深度 `M`、宽度 `N`）直接映射到物理 HBM channel pair，让读者一眼看懂单次查询如何获得并行读带宽。

### 4.3 证据边界与可借鉴点

17.4×/12.8×/16.8× 属于**同吞吐目标下的系统级部署对比**，并非单颗 FPGA 芯片功耗实测；Silkroad 在纯 Mbps/W 上更高但规模目标不同。Tiara 展示了如何先拆任务画像再按器件原生长项画清快慢路径。


## 5. Taurus：交换机数据面的逐包机器学习架构

- **论文**：*A Data Plane Architecture for Per-Packet ML*（ASPLOS 2022，[作者版 PDF](https://arxiv.org/pdf/2002.08987) ｜ [DOI](https://doi.org/10.1145/3503222.3507726)）
- **一句话核心**：用受限但能覆盖多类 ML 的空间 MapReduce/SIMD 模块填补交换机 MAT/VLIW 表达缺口，同时保留非 ML 包的完整线速旁路。

### 5.1 设计逻辑链

- **设计需求**：传统 match-action/VLIW 数据面缺少循环与乘加原语；控制面响应常超 10 μs，外接加速器会引入额外链路与批处理延迟。需要在交换机内完成逐包推理而不拖慢普通转发。
- **设计原则**：抽象出比通用 CPU 受限得多但覆盖多类 ML 的 MapReduce 模型，结合空间 SIMD、编译期循环展开、8-bit 定点与片上 SRAM；非 ML 报文必须能零干扰 bypass。
- **硬件实现**：Parser 后串联预处理 MAT、MapReduce block、后处理 MAT 与调度器，并为包头、包体与非 ML 流量留独立 bypass/queue。MapReduce 内部采用 MU/CU 棋盘阵列，单个 CU 拆成 FU + 流水寄存器的三级流水与规约通路。
- **实验闭环（ASIC 综合与芯片模型）**：15 nm、1 GHz 工艺下，KMeans / SVM / DNN 均达 **1 GPkt/s**，延迟 61 / 83 / 221 ns，面积 0.3 / 0.6 / 1.0 mm²，功耗 177 / 395 / 647 mW。12×10 阵列占 4.8 mm²，按 500 mm² / 270 W 交换芯片模型折算，整芯片面积 +3.8%、功耗 +2.8%（LSTM 延迟 805 ns，非 1 GPkt/s 模型）。

### 5.2 图解赏析：从完整旁路下钻到计算单元

![Taurus Fig.6：修改后的 packet-processing pipeline](figures/hardware_design_papers/taurus_fig6_pipeline.png)

Fig.6（p.6）把主计算链与 header bypass、packet body bypass、多队列合流一并画出，打消读者“普通转发是否会被 ML 模块卡住”的疑虑。

![Taurus Fig.7–8：MapReduce block 与三级 CU](figures/hardware_design_papers/taurus_fig7_8_mapreduce_cu.png)

Fig.7–8（p.6）标准地示范了“整条流水 → 新增 block 与外部接口 → 单元内部 lane 与 stage”的三级下钻画法。

### 5.3 证据边界与可借鉴点

Taurus 面积与功耗来自 15 nm 综合与芯片估算模型，并非流片实测；其最大亮点是提炼最小可执行抽象，并把时延、面积、功耗和整芯片占比同表并列交代。


## 6. Menshen：高速可编程数据包流水线的多租户隔离

- **论文**：*Isolation Mechanisms for High-Speed Packet-Processing Pipelines*（NSDI 2022，[会议页](https://www.usenix.org/conference/nsdi22/presentation/wang-tao) ｜ [PDF](https://www.usenix.org/system/files/nsdi22-paper-wang_tao.pdf)）
- **一句话核心**：易切分资源做空间 partition，难切分资源加轻量 overlay，用紧凑 `VID / module ID` 贯穿 parser、match-action、内存与 deparser。

### 6.1 设计逻辑链

- **设计需求**：多个独立 P4 模块共享一条空间 RMT 流水线时，必须同时实现行为、性能与资源隔离，并支持单模块热重配置而不中断其他租户；传统 OS 时间分片思路无法套用到线速空间流水。
- **设计原则**：充裕易切的资源做空间划分，共享难切的资源加每模块 overlay 表；让 `module ID (VID)` 随包贯穿全流水，并把重配置路径与数据包路径彻底分开。
- **硬件实现**：在基线 RMT 中加入 packet filter、module-aware parser action、key extractor/mask table、带 VID 的 match key、segment table 地址翻译与 module-aware deparser，用并行 parser 与更深流水掩盖配置读取延迟。
- **实验闭环（FPGA 实测 + 45 nm 综合）**：5 级 RMT 改造为 Menshen 后，NetFPGA LUT 仅增 0.65%（200,573→200,733，BRAM 不变 641），Corundum LUT 仅增 0.15%（235,686→235,903，BRAM 316）；Corundum 上 ≥256 B 包达 **100 Gb/s**（满速延迟约 1.2 μs），热重配置不干扰其他租户。45 nm 综合流水块面积 9.71→10.81 mm²（+11.4%），按流水占芯片 ≤50% 推算整芯片约 +5.7%。

### 6.2 图解赏析：在基线图上做颜色差分

![Menshen Fig.2：总体硬件与软硬件接口](figures/hardware_design_papers/menshen_fig2_architecture.png)

Fig.2（p.5）用颜色明确区分“原有 RMT / 修改模块 / 新增模块”，重配置走红色虚线、数据走黑色实线，让读者一眼分清创新边界。

![Menshen Fig.3–4：module-aware parser 与 processing stage](figures/hardware_design_papers/menshen_fig3_4_parser_stage.png)

Fig.3–4（p.5）将抽象隔离原则逐项落到 `VID` 索引表、mask 与地址翻译，杜绝“口头宣称隔离”。

### 6.3 证据边界与可借鉴点

ASIC 整芯片 +5.7% 属于由局部流水块综合推算的估算值，引用时须保留该前提；Menshen 的“基线差分画法”和“逐资源决定 partition 或 overlay”的方法极具复用性。


## 7. SRNIC：面向大连接规模与有损网络的 RDMA 网卡

- **论文**：*A Scalable Architecture for RDMA NICs*（NSDI 2023，[会议页](https://www.usenix.org/conference/nsdi23/presentation/wang-zilong) ｜ [PDF](https://www.usenix.org/system/files/nsdi23-wang-zilong.pdf)）
- **一句话核心**：先算清片上状态容量账本，再通过无缓存调度、协议头扩展与大状态卸载到主机内存逐项“消表”。

### 7.1 设计逻辑链

- **设计需求**：商用 RNIC 连接数超过片上 cache 容量后会剧烈颠簸（常止步于数百 QP），PFC 也限制扩展。若直接为 10K QP 保留传统状态：WQE cache 9.8 MB、选择重传 bitmap 3.0 MB、乱序缓存 4.9 GB、在途请求表（ORT）114.4 MB，远超片上 SRAM 预算。
- **设计原则**：高频顺序 common case 留硬件快路径；低频丢包与乱序元数据交 CPU 慢路径；把大表移回主机内存并用批量 PCIe 隐藏往返，把宝贵片上 SRAM 留给最关键的 active QPC。
- **硬件实现**：无缓存 SQ 调度器用 Event Mux 汇聚 doorbell、credit 与 dequeue 事件，只把 ready QP 放进极小调度队列，DMA 批量拉取 WQE/data 不驻留片上；用包头扩展省掉 reorder buffer/ORT，用 bitmap-onloading 将大位图放主机，网卡只留 CtrlQ/RetryQ 元数据。
- **实验闭环（FPGA 实测）**：300 MHz、PCIe Gen3×16、100 GbE；**10K QP 仅耗 4.4 MB SRAM**，达 **97 Gb/s、3.3 μs**，CPU 开销 < 5%。单位 SRAM 可支撑的高性能 QP 数是 ConnectX-5 的 18×；1% 丢包下仍维持约 75 Gb/s goodput（CX-6 仅约 25 Gb/s）。资源占用 101k LUT、141k FF、621 BRAM、48 URAM。

### 7.2 图解赏析：跨层贯通的快慢路径与闭环调度

![SRNIC Fig.4：整体架构与三类数据路径](figures/hardware_design_papers/srnic_fig4_architecture.png)

Fig.4（p.7）用蓝线、红实线、红虚线贯通 CPU、PCIe、DMA 与 RNIC 内部，直观检验正常路径是否被 CPU 打断、异常在哪一层上送。

![SRNIC Fig.6：cache-free SQ scheduler](figures/hardware_design_papers/srnic_fig6_sq_scheduler.png)

Fig.6（p.8）把事件源、ready bits、调度队列、DMA 与拥塞反馈连成完整闭环，比只画一个“Scheduler”方框清楚得多。

### 7.3 证据边界与可借鉴点

SRNIC 示范了最硬核的“容量账本驱动设计”：把每张表占多少 MB 摊在台面上，再利用常/罕见路径不对称逐张消灭。


## 8. ACCL+：可运行时换算法的 FPGA 集合通信引擎

- **论文**：*ACCL+: an FPGA-Based Collective Engine for Distributed Applications*（OSDI 2024，[会议页](https://www.usenix.org/conference/osdi24/presentation/he) ｜ [PDF](https://www.usenix.org/system/files/osdi24-he.pdf)）
- **一句话核心**：把常变的集合通信 schedule 留在微控制器固件里，把稳定高速的数据搬运做成并行硬件原语，用 adapter 隔离网络与平台差异。

### 8.1 设计逻辑链

- **设计需求**：FPGA 集合通信需要兼容 UDP/TCP/RDMA、消息与流式、主机与 FPGA 内核，并能在运行时切换算法（每次改算法都重新综合动辄数小时）；但纯微控制器串行执行又撑不住高带宽。
- **设计原则**：明确定义 G1–G5 目标（标准 API、运行时灵活、跨平台、多传输协议、高吞吐低延迟），通过“adapter 隔平台 + uC 管策略 + 并行硬件做搬运”解耦变与不变。
- **硬件实现**：系统分主机驱动、shell/POE adapter、CCLO 引擎与应用内核。CCLO 控制面含微控制器、RxBuf Manager 与 Data Movement Processor（DMP）；数据面含 Rx/Tx、片上网络与规约/压缩插件。DMP 解码 microcode，并行调度三路操作数/结果命令并完成对齐与提交。
- **实验闭环（FPGA 实测）**：100G RDMA 下 send/recv 达 **95 Gb/s**；10 卡 U55C 跑 DLRM 相对 32-vCPU TensorFlow 延迟低两个数量级、吞吐高一个数量级。CCLO 引擎本身占 LUT 12.1%、DSP 1.6%、BRAM 5.7%（TCP POE 另占 LUT 19.8%，RDMA POE 另占 LUT 13.0%）。

### 8.2 图解赏析：从系统边界到控制/数据分离再下钻 DMP

![ACCL+ Fig.2：FPGA collective communication library 系统总图](figures/hardware_design_papers/acclplus_fig2_system_overview.png)

Fig.2（p.5）先交代主机、静态 shell、PCIe、存储、网络与用户核的边界，再进入 CCLO 内部。

![ACCL+ Fig.3：CCLO engine](figures/hardware_design_papers/acclplus_fig3_cclo_engine.png)

Fig.3（p.6）红线标控制面、蓝线标数据面，配合 1–6 序号标出从命令仲裁到 `Rx_Notif / Tx Ctrl / Mem Ctrl` 的交互时序。

![ACCL+ Fig.4：Data Movement Processor](figures/hardware_design_papers/acclplus_fig4_dmp.png)

Fig.4（p.6）下钻 DMP 的三路并行命令与对齐/retire，解释为何能在保留固件灵活性的同时喂满高带宽数据通路。

### 8.3 证据边界与可借鉴点

CCLO、POE 协议栈与应用内核的资源分列报告，不能把 12.1% LUT 误当整卡开销；部分主机侧集合通信受 XRT 路径限制，并非所有包长都胜过 MPI。


## 9. Cepheus：不改商用网卡的高性能 RoCE 组播加速

- **论文**：*Accelerating Datacenter Applications with High-Performance RoCE-Capable Multicast*（HPCA 2024，[作者版 PDF](https://hydrazeng.github.io/pubs/2024/cepheus-hpca24.pdf)）
- **一句话核心**：保持端侧商用 RNIC 的一对一 RoCE 语义完全不变，把组播连接桥接、报文复制与多对一 ACK/CNP 反馈聚合放进网络侧 FPGA 加速器。

### 9.1 设计逻辑链

- **设计需求**：RoCE/QP 天生是一对一语义，直接叠加网络组播会导致一份数据招来多路 ACK/NACK/CNP，引发反馈内爆并破坏重传与拥塞控制；同时现实数据中心不希望修改商用 RNIC。
- **设计原则**：端侧透明、网内桥接——只做必要的包头重写、组播复制与反馈聚合，并分层存储 group 与 path 状态，让发送端看到的仍是兼容的一条反馈流。
- **硬件实现**：经 MFT 注册建立组播转发树；叶加速器将 multicast ID 映射为各接收端 IP/QPN 完成复制与桥接，反向路径聚合 ACK/NACK 并过滤 CNP；MFT 通过 Path Index + Path Table 解耦组状态与下一跳端口状态。
- **实验闭环（FPGA 实测）**：4 条 100 Gb/s 数据流水合计仅占 **4.8% LUT（53k）、0.7% FF、4.9% BRAM**。小消息 `MPI_Bcast` 延迟降 2.5–5.2×，大消息吞吐升 1.3–2.8×；存储副本复制吞吐提升 2.7×，HPL 完成时间最多降 12%。

### 9.2 图解赏析：固定拓扑讲三段式协议故事

![Cepheus Fig.2：MFT 注册、数据复制和 ACK 聚合](figures/hardware_design_papers/cepheus_fig2_architecture_workflow.png)

Fig.2（p.4）复用同一张拓扑依次呈现建树、数据复制与反馈聚合，节点位置不变而高亮路径切换，极易追踪状态生命周期。

![Cepheus Fig.7：testbed 与 FPGA accelerator pipeline](figures/hardware_design_papers/cepheus_fig7_fpga_pipeline.png)

Fig.7（p.8）把模块流水与资源开销小表紧挨着排版，让功能路径和硬件成本一目了然。

### 9.3 证据边界与可借鉴点

资源结论仅限 FPGA 原型，文中关于 ASIC 面积与功耗的探讨属于可行性分析而非实测。其“三阶段固定拓扑协议图 + 模块资源并置”画法非常清晰。


## 10. OptimusPrime：在流水线与 RTC 核之间动态变形的数据面

- **论文**：*Unleash Dataplane Programmability through a Transformable Architecture*（SIGCOMM 2024，[作者版 PDF](https://cs.stanford.edu/~keithw/sigcomm2024/sigcomm24-final12-acmpaginated.pdf) ｜ [DOI](https://doi.org/10.1145/3651890.3672214)）
- **一句话核心**：提取流水线 MAU 与 run-to-completion（RTC）核共享的寄存器/ALU/存储做成可变形块，再以“常规链路 + 外环 + 内环”轻量互连动态分配角色。

### 10.1 设计逻辑链

- **设计需求**：纯流水线吞吐高但遇到复杂长依赖、有状态计算只能反复 recirculation（吞吐断崖）；纯 RTC 核灵活但面积功耗差；固定比例混合架构又会随负载变化浪费一侧资源。
- **设计原则**：复用两类执行单元共通的 register array、ALU/SALU 与片上存储，封装为 `transformable block`，仅增加少量模式专用控制；用三类轻量互连替代昂贵的全连接 crossbar，由编译器按应用决定每块角色。
- **硬件实现**：Pipeline 模式由 Match/Action/VLIW 驱动共享数据通路；RTC 模式由 Decoder/PC/指令存储驱动同一 ALU 与寄存器。全芯片常规路径连 parser→MAU→deparser，outer ring 送绕行 PHV，inner ring 供核间与共享内存通信。
- **实验闭环（综合 + FPGA 原型）**：单变形块相对基线增 LUT 13.12%、FF 15.72%、BRAM 3.03%，45 nm 整芯片面积 100.70→106.12 mm²（**+5.38%**）。FPGA 原型参数聚合达约 990 Gb/s 基准，相对纯流水最高提速 1.5×；混入背景流量时纯流水因 recirculation 掉速约 1/3，而 OptimusPrime 基本稳住。

### 10.2 图解赏析：纹理区分复用组件与三环互连

![OptimusPrime Fig.1：transformable block](figures/hardware_design_papers/optimusprime_fig1_transformable_block.png)

Fig.1（p.4）用灰纹标出双模共享硬件、红虚线标流水模式、绿线标 RTC 模式，精准交代复用比例与额外开销。

![OptimusPrime Fig.2：normal path、outer ring 与 inner ring](figures/hardware_design_papers/optimusprime_fig2_architecture.png)

Fig.2（p.5）把三类通信语义约束成可落地的三环拓扑，避免画成不切实际的任意连线。

### 10.3 证据边界与可借鉴点

1.5× 对应特定参数聚合负载，不可泛化为所有场景的统一倍数；更准确的价值表述是“避免复杂功能触发 recirculation 导致的吞吐断崖”。


## 11. Tassel：用分层调度打造高速精确的 RNIC 限速器

- **论文**：*Fast, Scalable, and Accurate Rate Limiter for RDMA NICs*（SIGCOMM 2024，[作者版 PDF](https://cse.hkust.edu.hk/~kaichen/papers/tassel-sigcomm24.pdf) ｜ [DOI](https://doi.org/10.1145/3651890.3672215)）
- **一句话核心**：把“全流排序只发一包”拆成两级——上层大规模流粗调度批量取包，下层仅对即将发送的少量包做高精度硬件排序。

### 11.1 设计逻辑链

- **设计需求**：RNIC 限速器需同时兼顾 100 Kb/s–100 Gb/s 跨度精度、16K 流规模与 ~110 Mpps 速率；传统全流精排每次只发一包，16K 流下仅约 34.5 Mpps，撑不住 100G 小包。
- **设计原则**：解耦流级扩展性与包级发包速率——上层做流级粗调度并自适应批量取包隐藏延迟，下层通过 packet filter 控制规模，只精排近期可发的少量包；不同阶段匹配不同数据结构。
- **硬件实现**：Tier-1 管理数万 flow，Tier-2 只处理数百 imminent packets。Timeline 不迷信单一结构，而是按需求组合：**QP 调度用流水堆（pipelined heap）、就绪判定用时间轮（timing wheel）、包序精排用寄存器阵列（register array）**。
- **实验闭环（FPGA 实测）**：16K 流达 **125 Mpps**（约 SE-PIEO 的 3.6×），128 B 消息打满 100 Gb/s，覆盖 100 Kb/s–100 Gb/s 精度；仅占 ALM 4.4%、FF 0.65%、BRAM 0.44%（约 115 KB），最坏额外 PCIe 带宽约 2.2%。

### 11.2 图解赏析：从分层闭环到“需求 → 数据结构”决策图

![Tassel Fig.7：hierarchical rate limiting](figures/hardware_design_papers/tassel_fig7_hierarchical_rate_limiter.png)

Fig.7（p.6）用编号 1–8 串起上层粗调度与下层精排的完整循环。

![Tassel Fig.10：Tassel 在 RNIC 中的总体架构](figures/hardware_design_papers/tassel_fig10_rnic_architecture.png)

Fig.10（p.8）展示限速器如何嵌入 Host QP/WQE、PCIe、DMA 与 transport 之间。

![Tassel Fig.11：不同 stage 对应不同数据结构](figures/hardware_design_papers/tassel_fig11_timeline_hardware.png)

Fig.11（p.9）堪称教科书级的“规模/速率需求 → 硬件数据结构选型”决策图。

### 11.3 证据边界与可借鉴点

Tassel 打破了“用一个复杂大结构通吃全流程”的思维定式，并且实验精准一一对应快（Mpps）、大（16K flows）、准（全速率曲线）三项指标。


## 12. RpcNIC：围绕 PCIe 代价重构数据中心 RPC 卸载

- **论文**：*Enabling Efficient Datacenter RPC Offloading on PCIe-attached SmartNICs*（HPCA 2025，[作者版 PDF](https://pages.cs.wisc.edu/~mgliu/papers/RpcNIC-hpca25.pdf)）
- **一句话核心**：计算跟着数据亲和性走——接收端合并为一次性 one-shot DMA，发送端按内存位置切分 CPU 拷贝与网卡编码，消灭火花四溅的小 PCIe 事务。

### 12.1 设计逻辑链

- **设计需求**：PCIe SmartNIC 易于部署，但平台实测 PCIe 访问约 1250 ns / 12.8 GB/s。逐字段反序列化触发大量小 DMA 与指针追逐；若把序列化硬塞给 NIC，又会用慢 PCIe 替代快 host memcpy。
- **设计原则**：RPC 层与传输层协同设计；按字段归属决定放主机还是网卡内存；接收合并为 one-shot DMA，发送按 memory affinity 分工，用 schema 表把消息格式变化变成配置而非改硬件。
- **硬件实现**：四路反序列化通道共享 Schema Table，每通道配 4 KB append-only Temp Buffer 聚合字段后一次 DMA；Target-aware 反序列化器决定数据落点，Memory-affinity 序列化器让 CPU/DSA 做本地拷贝、NIC 做编码与本地数据拼接。
- **实验闭环（FPGA 实测）**：one-shot DMA 平均提速 2.2×（小字段 <1 KB 达 3.1×）；亲和序列化省 74% 主机周期、总序列化耗时降 57%；图像压缩端到端吞吐是 ProtoACC-PCIe / CPU 的 **2.6× / 31.8×**，平均/P99 延迟降 2.6× / 1.9×。基础设施占 170K LUT（13%）、207K FF（8%）、552 BRAM（27%）。

### 12.2 图解赏析：用可数的跨边界箭头讲清数据移动代价

![RpcNIC Fig.3：软件栈与硬件架构](figures/hardware_design_papers/rpcnic_fig3_architecture.png)

Fig.3（p.5）用颜色区分主机字段、网卡核字段、schema 与序列化流，使每个字段的生产与消费位置全程可追踪。

![RpcNIC Fig.4：CPU-only、SmartNIC-only 与 memory-affinity serialization](figures/hardware_design_papers/rpcnic_fig4_serialization_strategies.png)

Fig.4（p.5）固定三方位置只换拷贝与编码归属，把抽象的“PCIe 慢”变成肉眼可数的跨界箭头。

### 12.3 证据边界与可借鉴点

资源表对应 RpcNIC 基础设施与编解码器，不含各类具体应用计算核。其“先画三套候选放置对比，再逐一用机制消灭跨 PCIe 箭头”的叙事极具说服力。


## 13. ClubHeap：用簇不变量实现每拍可入队的硬件优先级堆

- **论文**：*ClubHeap: A High-Speed and Scalable Priority Queue for Programmable Packet Scheduling*（NSDI 2025，[会议页](https://www.usenix.org/conference/nsdi25/presentation/chen-zhikang) ｜ [PDF](https://www.usenix.org/system/files/nsdi25-chen-zhikang.pdf)）
- **一句话核心**：把二叉堆节点扩成小簇（cluster）并合并 `pop+push` 为 `replace`，用不变量打破相邻操作的数据依赖，实现每周期入队（CPR = 1）的深流水。

### 13.1 设计逻辑链

- **设计需求**：可编程调度器（PIFO）须同时扛住 100 GbE 小包 148.8 Mpps 速率、大元素数 `N`、高精度优先级 `P` 与多逻辑队列 `M`。传统二叉堆连续 pop/push 有跨操作依赖难以流水，线性比较器面积又随 `N` 爆炸。
- **设计原则**：将单元素节点扩为小 cluster，以 `replace` 合并出队与入队，靠 cluster 不变量解除相邻层依赖让操作重叠推进；单层再拆为 READ / CMP / WRITE 追求 CPR = 1；存储上浅层静态独占、深层动态共享。
- **硬件实现**：一次操作逐周期向深层推进，新操作每拍涌入 Level 1。每级 processor 包含 READ、CMP、WRITE 与旁路转发 MUX，连接各层 PIFO 存储阵列。
- **实验闭环（FPGA 实测 + 45 nm 综合）**：U280 原型支持高达 `2^17` 元素、`2^8` 逻辑 PIFO、32-bit 优先级，吞吐约 **200 Mpps**（覆盖 100 GbE 最坏小包）。45 nm / 800 MHz 综合（`N=2^17, P=2^16, M=1`）下 K=2 ClubHeap 面积 4.83 mm²，仅为 BBQ（27.23 mm²）的 **17.7%**。

### 13.2 图解赏析：周期 × 层级图与存储映射解耦

![ClubHeap Fig.5：跨层 ClubHeap pipeline](figures/hardware_design_papers/clubheap_fig5_pipeline_overview.png)

Fig.5（p.6）横轴周期、纵轴堆层级，直接证明 Operation 2 无需等 Operation 1 走完整棵树即可安全入队。

![ClubHeap Fig.7：单级 processor](figures/hardware_design_papers/clubheap_fig7_processor.png)

![ClubHeap Fig.8：processor 与 PIFO memory 的组织](figures/hardware_design_papers/clubheap_fig8_pipeline_structure.png)

Fig.7（p.8）讲单级数据通路，Fig.8（p.9）把浅层独占/深层共享的容量策略并排画在处理器层级旁，时序与容量两张图完美互补。

### 13.3 证据边界与可借鉴点

ClubHeap 是调度器核而非整颗交换芯片；200 Mpps 来自 FPGA 原型，4.83 mm² / 17.7% 来自 45 nm 综合，二者分属不同平台证据，不可混为一谈。


## 14. RoCE BALBOA：模块化、可扩展的 100G RoCEv2 FPGA 协议栈

- **论文**：*RoCE BALBOA: Service-Enhanced RDMA Offload Engine for Data Center SmartNICs*（OSDI 2026，[会议页](https://www.usenix.org/conference/osdi26/presentation/heer) ｜ [PDF](https://www.usenix.org/system/files/osdi26-heer.pdf)）
- **一句话核心**：用 512-bit 标准 AXI4-Stream 横纵解耦 RoCEv2 协议栈，以双口 BRAM 隔离收发状态，并预留标准化 on-path / parallel-path / application offload 插槽。

### 14.1 设计逻辑链

- **设计需求**：明确定义 R1–R4：100G 且可演进至 200G；严格 RoCEv2 互操作；低资源低功耗给应用留足余量；开放模块化以便插入协议增强与服务卸载。
- **设计原则**：内部采用 512-bit AXI4-Stream @ 250 MHz（128 Gb/s 内部余量）；包头按协议层纵向切、RX/TX 横向切，分离 data / control / completion stream；状态表用双口 BRAM 防收发互锁。
- **硬件实现**：涵盖主机/GPU DMA、建链、仲裁、RX/TX 包头解析、payload 提取、ACK 时钟流控、独立 HBM 重传通路、并行 ICRC 流水与多类可替换 offload 插槽。
- **实验闭环（FPGA 实测 + post-route 估算）**：与商用网卡互操作打满 **100G**；插入 AES 加密仍保线速（仅加 11 cycles / 44 ns）；MTU 重传耗时约 1.86 μs。工具 post-route 报告基础栈仅占 **3.4% LUT（43.7k）、5.1% BRAM、4% FF、1.745 W**（比 Limago 省 18% LUT）；叠加 AES + ML-DPI 后总 LUT 仍低于 12.15%。设计闭合至 400 MHz，具备 200G 潜力。

### 14.2 图解赏析：复杂全栈图如何依然清晰可追踪

![BALBOA Fig.1：100G RoCEv2 完整硬件架构](figures/hardware_design_papers/balboa_fig1_architecture.png)

Fig.1（p.6）把 CPU/GPU、shell、DMA、协议流水、状态/重传内存、ICRC 与可替换插槽全部收在一张图里却毫不凌乱，秘诀有三：① 大虚线框先划系统边界；② 基础协议、可替换增强与应用卸载用不同底色区分；③ 外部接口统一从边缘接入，不让箭头横穿全图。

![BALBOA Fig.3：flow control、retransmission 与 ICRC](figures/hardware_design_papers/balboa_fig3_building_blocks.png)

Fig.3（p.8）克制地只挑最卡线速的三个核心模块下钻，并与总图编号一一锚定。

### 14.3 证据边界与可借鉴点

1.745 W 来自 FPGA 工具的 post-route 功耗估算而非板级实测；400 MHz 是时序收敛结果，尚未在板上实测 200G。其把 R1–R4 逐条对应到总线位宽、插槽标准与模块级资源表的严谨度极值得学习。


## 15. 候补论文与未展开说明

以下 7 篇同样优秀的硬件网络工作因主题重叠或定位侧重框架/软件路径，未在正文中逐篇展开，留作延伸检索清单：

| 论文 | 会议 | 核心亮点 | 未进主清单的原因 |
|---|---|---|---|
| **Rosebud** | ASPLOS 2023 | RPU memory 与控制/包流图清晰 | 偏开发框架，与 ACCL+/BALBOA 模块化主题重叠 |
| **ZeroNIC** | OSDI 2024 | NIC block diagram 与游标逻辑清晰 | 侧重软硬件路径分离，专用计算模块较少 |
| **Queue-Mem** | NSDI 2026 | ASIC 出入队列与控制器数据流清晰 | 主要复用现有 ASIC 队列/PFC 原语，非新增定制硬件模块 |
| **Falcon** | SIGCOMM 2025 | 需求→原则与传输层架构图优秀 | 公开论文更偏层级抽象，模块下钻与成本表弱于 SRNIC/BALBOA |
| **Sifter** | NSDI 2024 | Mini-PIFO/RCQ 与 VHDL 框图扎实 | 同属调度器，主清单优先保留具 2025 双证据的 ClubHeap |
| **RingLeader** | NSDI 2023 | NIC 请求调度与规约树数据流清晰 | 与 SRNIC / Tassel 的 NIC 调度主题重叠 |
| **FPISA** | NSDI 2022 | MAU stage 数据表示变换极佳 | 偏新增浮点原语，交换流水线已由 Taurus/Menshen 覆盖 |


## 16. 结语：一张可带走的写作与设计清单

如果要把这套网络定制硬件方法论直接用到自己的设计与论文写作中，可以浓缩为一句话闭环：

> **用一个可量化瓶颈定义需求；从路径、状态或访问模式的不对称性提炼 3–5 条可落地的架构原则；让每条原则在总图里对应一个模块或接口、在细节图里对应一条 datapath 或数据结构；最后用模块微基准、整条通路速率、资源/面积/功耗（标清实测与估算边界）及端到端应用消融四层实验逐项闭环。**
