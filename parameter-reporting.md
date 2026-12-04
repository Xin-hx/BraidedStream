# BraidedStream parameter reporting and reproducibility

Parameter audit and supplementary text for Reviewer 1 Comment 4 and Reviewer 2 Comment 5, checked against the package, `main_rev1.tex`, the figure sources, and the frozen stimuli on 2026-12-03. English and Chinese supplementary prose follows the audit.

## 参数总表与核对结果 / Parameter inventory and consistency audit

当前包有 **1 个统计分辨率参数**（`bandwidthRatio`），**6 个 pipeline 公开选项**（含该带宽、4 个布局或编码选项、1 个诊断开关），以及 **15 个主图渲染选项字段**（含绘图层及样式输入）。时间刷另有 9 个公开字段，其中 8 个与主图同名，另有独立的 `layoutOrder`。下表按 API 的字段计数，`margin` 计作一个对象，输入数据、绘图事件、固定数值常量和历史版选项另列。IEEE VIS 2026 投稿指南鼓励公开影响算法结果的关键设置和可共享的代码、数据及评估材料。此处把影响解读的实际值放在主表，保留数值与出图细节供复现。[VIS 投稿指南](https://ieeevis.org/year/2026/info/call-participation/paper-submission-guidelines/#supplemental-material) · [VIS Open Practices](https://ieeevis.org/year/2026/info/open-practices/open-practices/) · [本轮审稿核对清单](../Submissions/rev1/revision_checklist.md#L173)

### A. 分析与布局选项 / Analysis and layout options

| 公开字段 / Option | 可选值 / Values | 当前包默认值 / Default | 作用与报告要点 / Effect |
| --- | --- | --- | --- |
| `bandwidthRatio` ($\beta$) | 有限正数；Demo 滑杆 0.10–1.50，步长 0.05 | **0.30** | $h=\beta\sigma_{\widehat P}$；同次分析所有类别和时间共用 $\beta$，每格 $h$ 由原始测度的标准差决定。影响 KDE、峰谷、盆地质量、分支间隙和 TPID；原始中位数及两侧偏离固定。 |
| `baselineMode` | `wiggle` / `sine` | **`wiggle`**（L2） | 改变整个堆叠的纵向位置。`sine` 的 Gaussian L2 尺度使用各层绝对厚度变化的中位数，pipeline 没有额外的 Sine 配置字段。 |
| `layoutOrder` | 省略 / 明确提供每个层 ID 一次，列表从底到顶 | **TPID 中心向外** | 默认由完整数据中所有类别共同有效的时间点计算，按 TPID 降序，同分以稳定 ID 打破；Demo 可切换按类别名排序。裁剪仅改变显示窗口。 |
| `envelope` | `true` / `false` | **`true`** | 开启时用 $D=A_-+A_+$ 做总额外空间预算，外部与内部分配共同分享该预算；关闭时外部空间为零，保留的内部分离量直接提供间隙。 |
| `branching` | `true` / `false` | **`true`** | 关闭时每个观测单元显示一条代表带，移除内部间隙；`envelope` 可独立保留。KDE 仍用于 TPID。 |
| `debug` | `true` / `false` | **`false`**；Demo 与案例脚本为 `true` | 提供每格峰位、质量、间隙及分支计数等诊断信息，供结果核对。 |

[Pipeline 默认值与布局入口](packages/braided-stream/src/core.ts#L18) · [预算和分支实现](packages/braided-stream/src/engine/braided.ts#L240) · [TPID](packages/braided-stream/src/engine/pid.ts) · [Demo 设置](app/src/composables/useWorkspace.ts#L19) · [带宽滑杆](app/src/components/ControlPanel.vue#L38)

### B. 主图、时间刷与导出 / Rendering, time filter, and export

| 字段 / Fields | 当前值及用法 / Values and use |
| --- | --- |
| `width`, `height`, `margin`（3） | 主图默认 SVG 坐标系 1180 × 620，四边距上/右/下/左为 24/28/64/64。允许正绘图区的自定义尺寸。时间刷绘图高度固定为 92。 |
| `start`, `end`（2） | 主图和刷选默认完整序列。端点为含首尾的观测索引；可调整显示区间。 |
| `smoothContours`（1） | 默认 `true`。绘图在观测间平滑基线、对齐分支和间隙；开启时每段采样数为 `clamp(ceil(Δx / 2), 1, 32)`，$\Delta x$ 为 SVG 横向距离；关闭时每段取一次细分。32 是上限。低级 `interpolateBraidedGeometry` 的可选 `subdivisions` 默认为 8，出图通过主渲染器明确传入上述规则。 |
| `showEnvelopeStroke`, `showRepresentativeStroke`, `showTimeCell`, `showBranchStroke`, `showYAxis`（5） | 主图组件 / Demo 默认依次为 `false`, `false`, `false`, `false`, `true`。描边、观测标线和轴影响读图，分支数量来自分析结果。 |
| `layers`, `palette`, `colorOverrides`（3） | 默认使用数据层和 `reference` 色板，亦支持 `tableau10`、`set2`、`paired`。可提供每层 `color` 和按 ID 的颜色覆盖，后者优先；Demo 初始自定义颜色为空。当前渲染器实色层/间隙填充透明度为 .82/.68。 |
| `highlightLayer`（1） | 默认 `null`，可用层 ID。低级 `renderChart` 还接收当前 `hover` 索引或 `null`，主图组件自行处理鼠标事件。 |
| 时间刷 `options`（9） | `width`, `height`, `margin`, `layers`, `layoutOrder`, `colorOverrides`, `palette`, `start`, `end`。`layoutOrder` 默认沿用 pipeline 结果，显式值只改览图排序；`height` 来自共用尺寸接口，时间刷输出仍为 92 高。 |

[公开渲染接口与默认值](packages/braided-stream/src/chart.ts#L10) · [尺寸、配色与时间刷](packages/braided-stream/src/render.ts) · [案例导出脚本](scripts/figures/generate-example-common.ts)

### C. 复现所需的固定值 / Fixed settings for reproduction

| 固定项目 / Setting | 当前包或当前案例脚本 / Current implementation | 原用户研究 V1 / Original study |
| --- | --- | --- |
| 分布及代表厚度 | 非负的原子/均匀混合测度；原始中位数和两侧一阶偏离。零方差保留点质量，分支质量为 1。输入质量和校验容差 $10^{-10}$。 | 使用冻结的合成等权样本，样本中位数与原始两侧偏离；$\beta=0.30$ 对样本测度生效。 |
| 空间预算 | `envelope=true` 时 $D=A_-+A_+$，比例隐含为 1。当前 API 已移除 `spaceBudgetGain`。 | 明确设 `spaceBudgetGain=1`，故启用形变时预算公式与当前案例一致；历史 `epsilon=10^{-9}` 用于辅助分位不确定度，当前包相同值写死在 pipeline。 |
| KDE 核、峰谷与尾部 | 零边界反射 Gaussian；从输入支持区间两侧扩展 $8h$ 后合并取样窗口，目标间距 $h/8$，每窗口 128–4096 个区间。尾界从 $\max+8h$ 起，必要时加倍至尾概率不超过 $10^{-10}$。局部极大/相邻谷底加 CDF 差，无额外峰显著性、峰距、质量筛选或分支数上限。 | 相同核和尾界规则，采用整个 $[0,\mathrm{upper}]$ 上 **257 个均匀网格点**。历史研究应继续用该检测器复现。 |
| 分位求解、TPID 数值积分 | KDE 分位数分段括区后二分 80 次。TPID 软重叠在支持断点分段后每段用 128 个 Simpson 区间，均匀成分的平滑均值积分也用 128 个区间；共同有效时间等权汇总。 | 分位数二分 80 次，重叠积分在单一积分区间用 128 个 Simpson 区间。TPID 排层、基线和带宽取值一致，积分网格存在版本差异。 |
| 输入预处理 | COVID 按官方权重归一化混合；七分位点为 .025/.10/.25/.50/.75/.90/.975，分位间线性、两端各保留 .025 端点质量。TCM 按诊次对齐，患者等权，已到诊未用药为零，未到诊剔除。下文保留完整说明。 | 七个分位点相同，直接从原始样本用线性分位插值取得；模态分析直接用原始样本。 |
| 插值、纵轴与条件 | 案例用 `smoothContours=true`，上下各留可见几何值域的 6%（零跨度时各留 1）。 | Braided 平滑，每个观测间隔常规 20 段、带 `hoverCell` 时 12 段；Hover 用紧密、无间隙的原始 p50 堆叠、basis 曲线和侧边 KDE。两条件共享 TPID 顺序、`wiggle` 规则和按类别 ID 分配的 `reference` 色板，分别按各自几何的范围加 6% 作纵轴。应用题设置 `showYAxis=true`，Hover 显示数值轴，Braided 显示厚度尺；主绘图坐标系 1000 × 520。 |

[当前分析数值实现](packages/braided-stream/src/engine/braided.ts#L99) · [输入验证](packages/braided-stream/src/input.ts) · [V1 冻结分析](../UserStudy/experiment/archive/v1/src/study/pipeline.ts#L11) · [V1 数值实现](../UserStudy/experiment/archive/v1/src/core/engine/braided.ts#L15) · [V1 绘图与条件](../UserStudy/experiment/archive/v1/src/vis/chart.ts#L44)

### D. 逐图与实验版本 / Figure and study settings

| 资产 / Asset | 带宽、基线、排序 / Bandwidth, baseline, order | 其他实际值与核验 / Other settings and provenance |
| --- | --- | --- |
| Fig. 1 teaser | **实际 $\beta$、基线和排序策略待核**。 | 论文 `fig1_teaser.pdf` 与 `teaser_v2.pdf` 字节一致；底图 `covid-full.svg` 缺少带宽与基线元数据。历史 Demo 默认值不能作为该次导出的证据。[Draw.io 源](../Draw/teaser/teaser_v2.drawio) · [底图](../Draw/teaser/covid-full.svg) |
| Fig. 2 方法示意 | **$\beta=0.25$**；示意堆叠以每时点总高度居中，预设底到顶 B/A/C；TPID 面板展示算出的 A/C/B 排名。 | 独立 Python notebook。静态 KDE 4,000 个点、时间分支每格 800 个点、TPID 320 个阈值。时间分支取最大分离处作两带简化；局部面板用 Gaussian 时间平滑 $\sigma_t=1$ 与 PCHIP 400 点，最终堆叠用 $\sigma_t=2$、形变放大 3 倍。论文 PDF 与归档 `illustration.pdf` 字节一致，图中 TPID 值 0.8913/0.8800/0.8650 与 notebook 输出相符，Draw.io 中两项分支 SVG 与 notebook 输出匹配。正文应注明示意用的简化与放大。[Notebook](../Draw/illustration_overview/draw.ipynb) · [Draw.io 源](../Draw/illustration_overview/illustration_v2.drawio) |
| Fig. 3 COVID 与当前导出 | **$\beta=0.30$**、`wiggle`、79 周 TPID；`envelope=true`、`branching=true`。 | 显示 2022-01-29 至 2022-04-02，KDE 快照为 01-29、02-19、04-02；四州用 `reference` 色板，关闭轮廓与纵轴。210 mm SVG、2480 px PNG。论文 PDF 有额外的 4 月 2 日放大图，矩阵轴刻度和当前 SVG 一致；此核验覆盖脚本设置和矩阵刻度，最终复合 PDF 的完整制作快照仍需归档。[配置](examples/configs/covid-selection.json) · [导出脚本](scripts/figures/generate-example-common.ts) |
| Fig. 4 TCM 与当前导出 | **$\beta=0.30$**、`wiggle`、63 次诊次 TPID；`envelope=true`、`branching=true`。 | 显示 visit 1–20，KDE 为 visit 5/20；只描两条重点类别的 envelope，颜色 `#FF7F00` / `#00A5CF`，关闭代表值、分支、时间标线描边及纵轴。主 SVG 120 mm，单个 KDE 与 CCDF 40 mm，CCDF 使用 $\log(1+x)$。论文 PDF 与归档 PDF 字节一致，内嵌归档 SVG 可追溯到 Draw.io；当前四个密度图刻度与 PDF 相符，81 条 CCDF 曲线与归档 SVG 的路径数据逐条一致。当前主图 SVG 是新版输出，归档主图路径存在差异。[Draw.io 源](../Draw/case/tcm.drawio) · [当前导出脚本](scripts/figures/generate-example-common.ts) |
| Fig. 5 原研究任务示意及实际 V1（32 人） | **$\beta=0.30$**、`wiggle`、TPID、`spaceBudgetGain=1`，参与者无法调整。 | 冻结题本指纹 `1254b2878a6719e4` 与全部 32 条正式记录的 `meta.stimulusHash` 一致；题本和归档 pipeline 的参数相符。Braided/Hover 共用分布设置，差别在可视编码与交互。论文中的流程拼版展示这些条件；参数以实际题本及客户端为准。[冻结题本](../UserStudy/experiment/archive/v1/public/stimuli.json) · [V1 研究补充材料](../UserStudy/supplement.md) |
| V2 补充预试 | **$\beta=0.30$**、`wiggle`、TPID 默认；固定 tarball 的旧接口 `braided.bandwidthRatio`。 | 9 题、每格 40 个合成样本，固定包 SHA-256 为 `7a7ef6dcf0bd2a06742c625b0af5507a901044e99311f34b1884bfb5fc5db4c8`。使用 Braided、平滑和 envelope/观测点描线，关闭代表值描线、分支描线和纵轴。tarball 无可调 gain，固定 $D=A_-+A_+$，使用自适应 KDE 网格。本地验证记录属于预试 QA。[冻结配置](../UserStudy/experiment/stimuli/stimuli-v2.json) · [运行适配器](../UserStudy/experiment/src/package-adapter.ts) · [验证记录](../UserStudy/experiment/docs/verification-20261202.md) |
| 补充材料 COVID 带宽对照 | 流图导出范围为 **0.10–0.80**，步长 0.10。数值扫描范围为 .100–.800，步长 .005。 | 每档流图导出为 `covid-bandwidth/stream-beta-X.XX.svg`，固定 .30 的全时段 TPID 层顺序、`wiggle` 和显示尺度。KDE 由外部 Python 使用 slice data 生成。以 2 月 19 日四州分支数全匹配且至少 90% 的 40 个单元分支数匹配计，.30 附近的连续采样范围为 **[.295, .310]**。[生成脚本](scripts/figures/generate-covid-bandwidth.ts) · [分析报告](artifacts/figures/covid-bandwidth-report.md) |

**一致性结论。** 当前 COVID、TCM 和正式 V1 在 $\beta=0.30$、`wiggle`、TPID 布局策略和单位形变预算上相符。V1 的固定网格、积分划分和呈现方式属于冻结研究版本。Fig. 2 用 $\beta=0.25$，Fig. 1 的实际设置待确认。

**结果统计图的设置。** 论文报告受试者层级 95% bootstrap 区间及双侧配对置换检验。RQ2/RQ3 的七项比较按准确率和耗时分别进行 Holm 校正，显著性阈值 .05。分析 notebook 用 10,000 次 bootstrap、99,999 次置换重抽样上限和随机种子 20260925。[论文分析方法](../Latex/6a9e786935d944458dd2c075/main_rev1.tex#L641) · [分析 notebook](../UserStudy/analysis/inspect.ipynb)

**Suggested manuscript wording.** “We used $\beta=0.30$ for the COVID-19 and TCM case exports and held that value fixed in the original user study. These analyses used the wiggle baseline and TPID-based layer ordering. The method illustration used $\beta=0.25$ in a separate schematic implementation. The supplement lists the figure settings, the user-study rendering conditions, and the version-specific numerical settings.”

## English

### 1. Bandwidth, branch detection, and layout

For each category and observed time, let $\widehat P$ be the input probability measure. The analysis uses Gaussian kernel smoothing reflected at zero, with bandwidth $h=\beta\sigma_{\widehat P}$, where $\sigma_{\widehat P}$ is the standard deviation of the input measure in that cell. The two case studies and the original user study used $\beta=0.30$, shared across categories and times within each analysis. The representative thickness and the two directional deviations are computed from the input measure around its median. Branches and the survival functions used for temporal probabilistic inclusion depth (TPID) are computed from the smoothed distribution. A zero-variance cell retains its point mass and has one branch of unit probability mass. [Analysis implementation](packages/braided-stream/src/engine/braided.ts) · [Original study configuration](../UserStudy/experiment/archive/v1/src/study/pipeline.ts)

The detector finds local maxima on the evaluated density grid. An interior plateau that rises above both neighbors is represented by its middle grid index, rounded down. The first grid point is accepted when its density is positive and at least as high as that of the next point. If no local peak is found, the grid maximum supplies one mode. The lowest grid density between adjacent maxima defines the basin boundary. Basin masses are obtained from differences in the smoothed CDF, with outer boundaries at zero and infinity, and normalized to sum to one. Each solid branch receives its basin's share of the representative thickness. The separation score integrates the positive density deficit relative to the lower of the two neighboring peaks, using the trapezoidal rule on the grid. The score determines the allocation of internal gap space. The detector applies no separate minimum peak height, prominence, interpeak distance, or basin mass, and imposes no maximum branch count. [Peak detection and gap allocation](packages/braided-stream/src/engine/braided.ts)

The numerical grid uses merged input-support windows extended by $8h$ on either side, clipped to the nonnegative domain and the numerical upper bound. In each window the target grid spacing is $h/8$, with 128 to 4,096 grid intervals. The initial numerical upper bound is the largest input value plus $8h$ and is doubled while the CDF there is below $1-10^{-10}$. These settings specify numerical evaluation. To explore a new dataset, start at $\beta=0.30$ and compare nearby values such as $0.20$ and $0.40$. A smaller value may retain minor peaks as additional branches. A larger value may merge nearby peaks. Moving a valley can also change branch thickness through the basin masses. Use a common $\beta$ for categories and times being compared, and report when an interpretation depends on the chosen value. [Numerical grid and support windows](packages/braided-stream/src/engine/braided.ts)

For both case figures, the stack uses the `wiggle` baseline and a TPID-based center-out layer order computed before the display window is cropped. The baseline sets the vertical offset of the stack at each time, and TPID determines the order of the layers. In the original user study, BraidedStream and Hover shared the centered wiggle baseline and TPID layer order. [Case generation](scripts/figures/generate-example-common.ts) · [Layout pipeline](packages/braided-stream/src/core.ts) · [Original study supplement](../UserStudy/supplement.md)

### 2. COVID-19 forecast preprocessing (Figure 3)

The analysis uses one-week-ahead incident-case forecasts from the U.S. COVID-19 Forecast Hub trained ensemble for Alabama, Kentucky, Mississippi, and Tennessee. Time is indexed by `target_end_date`. The bundled selection contains 79 weekly target dates per state from 31 July 2021 to 28 January 2023. The complete series determines the layout and TPID order. Figure 3 crops the streamgraph to 29 January–2 April 2022, with density snapshots on 29 January, 19 February, and 2 April. [Bundled input](examples/data/covid_inc_case_trained_members.json) · [Figure configuration](examples/configs/covid-selection.json)

For each available model, the quantile function is interpolated linearly between the reported probabilities $0.025, 0.10, 0.25, 0.50, 0.75, 0.90,$ and $0.975$. The function is held constant below the first and above the last probability, placing 2.5% mass at each endpoint through the tail extension. Each interpolated interval contributes a uniform component with mass equal to the difference between its endpoint probabilities, or a point mass if the reported values are equal. The resulting member distributions are mixed using the official model weights normalized within each state and target date. For the set $\mathcal A_{it}$ of available models and official weight $a_{ijt}$, the mixture weight is

$$
w_{ijt}=\frac{a_{ijt}}{\sum_{k\in\mathcal A_{it}}a_{ikt}},
\qquad j\in\mathcal A_{it}.
$$

The bundled JSON stores the normalized value in `weight` alongside `official_weight` and stores the sum of the available official weights in `available_weight_sum`. The converter reads the positive `weight` values and divides each by their sum again when constructing the mixture. Quantiles must be finite, nonnegative, and nondecreasing. Missing state–date cells in the selected series are rejected. The archived official ensemble quantiles and available weight coverage are retained as metadata. [COVID converter](examples/converters/covidConverter.ts)

**Local key for Figure 3.** Dashed lines mark the snapshot dates. The density matrix follows the streamgraph from top to bottom by state and runs left to right by date. Each cell has its own forecast-value and density scales. The horizontal axis runs from zero to the 99.5th percentile of the smoothed distribution. Read peak shapes within each cell and use its ticks for numerical comparisons. [Case generation](scripts/figures/generate-example-common.ts)

### 3. TCM prescription preprocessing and display cutoff (Figure 4)

The case contains 33 patients, 24 medication categories, and 63 observed ordinal visit positions. Each patient's records are sorted by date and aligned by visit number. At a given visit, a patient who attended but did not receive a medication in the category contributes a zero dose. A patient without that visit is excluded from the cell denominator. The case input has no weight column, so all patients observed at a given visit receive equal weight. The converter starts from the recorded category totals and, when a corresponding prescription entry is available, moves the recorded dose of Fuzi (附子) from the unclassified category to the warming-yang category while preserving total dose. [TCM converter](examples/converters/tcmConverter.ts) · [Case verification](docs/reports/measure-refactor-report.md)

The streamgraph shows visits 1–20 to limit the visual emphasis on the sparsely observed tail. Visit 20 is a fixed display endpoint, and 12 patients contribute to that visit. The density insets show visits 5 and 20, with 29 and 12 patients, respectively. TPID and layer order use all 63 observed visit positions. The survival-function panels also cover all 63 positions for the two highlighted categories. They plot $P(\mathrm{dose}>x)$ on a shared $\log(1+\mathrm{dose})$ horizontal scale, with greater opacity for later visits. Degenerate visits are shown using short marks at their single observed dose. [Case generation](scripts/figures/generate-example-common.ts)

**Local key for Figure 4.** Orange identifies LiangXue-ZhiXue and blue identifies BuXu. At each highlighted cross-section, the combined vertical thickness of the solid branches encodes the median dose. Each branch's share of that thickness is proportional to its modal basin mass. The two exterior portions of the envelope show the allocation to lower- and upper-side deviations. Match the labeled cross-sections at visits 5 and 20 with the corresponding density panels. [Case generation](scripts/figures/generate-example-common.ts)

### 4. Code, data, and interactive materials

The source tree contains the TypeScript analysis package, the browser application, the case converters, and the case-figure scripts. The repository includes the illustration data and the processed public COVID-19 forecasts used for Figure 3. The TCM patient-level records require authorized access and are excluded from Git and public builds. With authorized access, place the input at `examples/data/private/TCMRecord.csv` to reproduce the TCM figure locally. A public installation can reproduce the COVID case and exercise the TCM conversion using the synthetic test fixtures. [Project README](README.md) · [Data availability](examples/data/README.md)

With Node.js 26 or later, run the following commands from the repository root. Run `npm run figures:tcm` after placing the authorized file locally. The figure scripts build the package and write to `artifacts/figures/`.

```sh
npm ci
npm run figures:covid
npm run figures:covid-bandwidth
npm run figures:tcm
```

Start the local viewer with `npm run dev`. It supports bandwidth adjustment, time filtering, and layer focus. The public application can display the illustration and COVID datasets. A local development session can also display TCM when the authorized input is present. The case exporters provide a COVID detail SVG and separate TCM density and survival-function SVGs for closer inspection. [Viewer and export instructions](README.md) · [Generated figure entry points](scripts/figures/generate-example-common.ts)

### 5. Empirical performance

The repository records a historical performance comparison on Windows with Node.js 24.22.1. Both revisions used the same normalized input, $\beta=0.30$, and debug output. Analysis time is the median of three sequential runs and excludes file parsing. The optimized times include preparation of the input snapshot. The initial SVG column reports a separate single jsdom measurement of SVG path and DOM creation for the optimized revision, excluding browser layout and paint. The measurements cover the listed workloads. [Benchmark protocol and results](docs/performance.md)

| Dataset | Layers × times | Measure components | Analysis before optimization (ms) | Analysis after optimization (ms) | Initial SVG after optimization (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Illustration | 3 × 220 | 27,720 | 1,949 | 1,219 | 45 |
| COVID selection | 4 × 79 | 20,841 | 2,693 | 1,642 | 56 |
| Synthetic atoms | 1 × 135 | 52,920 | 4,207 | 469 | 16 |

## 中文

### 1. 带宽、分支检测与布局

对每个类别及观测时间，将输入分布记为概率测度 $\widehat P$。分析在零边界采用反射高斯核平滑，带宽为 $h=\beta\sigma_{\widehat P}$，其中 $\sigma_{\widehat P}$ 是该单元输入测度的标准差。两个案例和原用户研究均使用 $\beta=0.30$，每项分析内的各类别和各时间点共享该取值。代表层厚度用原始分布的中位数计算，原始分布相对于中位数的偏差用于计算两个方向的偏差量。分支和时序概率包含深度（TPID）使用平滑后的分布及其生存函数。方差为零的单元保留点质量，对应一个概率质量为 1 的分支。[分析实现](packages/braided-stream/src/engine/braided.ts) · [原用户研究配置](../UserStudy/experiment/archive/v1/src/study/pipeline.ts)

检测器在采样后的密度网格上识别局部极大值。内部平顶高于两侧相邻点时，取平顶中间的网格索引并向下取整。第一个网格点的密度为正且不低于下一个点时，将其视为峰。若未检测到局部峰，则使用网格上的最大值对应的位置作为模态。相邻峰之间密度最低的网格点划分模态区间。各区间的概率质量由平滑累积分布函数作差得到，最外侧边界为零和无穷大，随后将质量归一化至总和为 1。各实色分支按对应区间的质量占比分配代表层厚度。分离度以两个相邻峰中较低的峰高为基准，对正的相对密度缺口在网格上用梯形法积分，并据此分配内间隙。检测器没有另设最小峰高、峰显著度、最小峰距或最小模态区间质量，也没有设置分支数上限。[峰检测及间隙分配](packages/braided-stream/src/engine/braided.ts)

数值计算将输入支持区间向两侧各延伸 $8h$，裁剪到非负定义域和数值上界内，再合并重叠窗口。每个窗口的目标网格间距为 $h/8$，区间数限制在 128 至 4,096。数值上界初始为最大输入值加 $8h$，当该处累积概率小于 $1-10^{-10}$ 时将上界加倍。以上是数值计算设置。探索新数据时，可从 $\beta=0.30$ 开始，并与 $0.20$ 和 $0.40$ 等相近取值比较。较小的取值可能保留小峰，使其成为额外分支。较大的取值可能让相邻峰合并。谷位置移动也可能改变各模态区间的质量和分支厚度。需要比较的类别和时间点应共享同一个 $\beta$，并说明哪些解读依赖所选取值。[数值网格及支持窗口](packages/braided-stream/src/engine/braided.ts)

两个案例图均采用 `wiggle` 布局基线，并在裁剪显示窗口前用 TPID 确定从中心向外的层顺序。基线决定各时间点整组堆叠的垂直偏移，TPID 决定层间排序。原用户研究中的 BraidedStream 和 Hover 共享居中的 wiggle 基线和 TPID 层顺序。[案例生成](scripts/figures/generate-example-common.ts) · [布局管线](packages/braided-stream/src/core.ts) · [原用户研究补充材料](../UserStudy/supplement.md)

### 2. COVID-19 预测预处理（图 3）

案例使用美国 COVID-19 Forecast Hub 训练集成中 Alabama、Kentucky、Mississippi 和 Tennessee 四州的一周前瞻新增病例预测。时间以目标结束日期 `target_end_date` 为索引。仓库所附数据中，每州有 79 个周度目标日期，范围为 2021 年 7 月 31 日至 2023 年 1 月 28 日。布局及 TPID 层排序使用完整序列。图 3 的河流图展示 2022 年 1 月 29 日至 4 月 2 日，并展示 1 月 29 日、2 月 19 日及 4 月 2 日的密度快照。[案例输入](examples/data/covid_inc_case_trained_members.json) · [出图配置](examples/configs/covid-selection.json)

对每个可用模型，在概率 $0.025、0.10、0.25、0.50、0.75、0.90、0.975$ 对应的分位点之间线性插值。低于首个概率和高于最后一个概率的部分沿用端点值，因此外推尾部各在相应端点贡献 2.5% 的概率质量。每个插值区间形成一个均匀成分，其质量等于两端的概率差；若两端分位值相同，则形成点质量。成员分布按州和目标日期混合。设 $\mathcal A_{it}$ 为可用模型集合，$a_{ijt}$ 为官方模型权重，则混合权重为

$$
w_{ijt}=\frac{a_{ijt}}{\sum_{k\in\mathcal A_{it}}a_{ikt}},
\qquad j\in\mathcal A_{it}.
$$

案例 JSON 在 `official_weight` 旁以 `weight` 保存归一化后的权重，并以 `available_weight_sum` 保存可用模型的官方权重之和。转换器读取正的 `weight`，并在构造混合分布时再除以该组 `weight` 之和。输入分位值必须有限、非负且单调不减。若所选序列缺少某个州与日期组合，则报错。官方集成分位值及可用权重覆盖量保留为元数据。[COVID 转换器](examples/converters/covidConverter.ts)

**图 3 局部读图说明。** 虚线标记快照日期。右侧密度矩阵的行与河流图自上而下的州层对应，列按日期从左到右排列。各单元具有独立的预测值和密度坐标尺度，横轴从零延伸至平滑分布的第 99.5 百分位数。可在单元内辨读峰形，比较具体数值时应参照各自的刻度。[案例生成](scripts/figures/generate-example-common.ts)

### 3. TCM 处方预处理与展示截点（图 4）

案例包括 33 位患者、24 个药物类别和 63 个有观测的序数诊次。每位患者的处方按日期排序，再以诊次序号在患者之间对齐。已就诊但未开具某类别药物的患者为该类别贡献一个零剂量。没有该次就诊记录的患者不计入该单元的分母。案例输入没有权重列，因此每个诊次的观测患者等权。转换器以记录中的类别总剂量为基础。存在相应处方条目时，将附子剂量从未分类移至温阳类，并保持总剂量。[TCM 转换器](examples/converters/tcmConverter.ts) · [案例核查](docs/reports/measure-refactor-report.md)

河流图显示第 1–20 次诊次，以减少对观测稀疏尾段的视觉强调。第 20 次是固定的显示截点，有 12 位患者。密度小图展示第 5 次和第 20 次诊次，分别有 29 和 12 位患者。TPID 及层排序使用全部 63 个有观测的诊次。两个高亮类别的生存函数图也覆盖全部 63 个诊次，并在共用的 $\log(1+\mathrm{dose})$ 横轴上绘制 $P(\mathrm{dose}>x)$。诊次越晚，曲线越不透明。分布退化为点质量时，以该剂量处的短标记表示。[案例生成](scripts/figures/generate-example-common.ts)

**图 4 局部读图说明。** 橙色为凉血止血类，蓝色为补虚药。在每个高亮截面，将各实色分支的垂直厚度相加即可得到编码中位剂量的代表层厚度。各分支厚度按模态区间质量分配。包络外侧的下部和上部反映两个方向的偏差分配。第 5 次及第 20 次诊次的标记可与对应的密度小图配对阅读。[案例生成](scripts/figures/generate-example-common.ts)

### 4. 代码、数据及交互材料

代码目录包含 TypeScript 分析包、浏览器应用、案例转换器和出图脚本。仓库包含示意数据及图 3 所用的公开 COVID-19 处理后预测数据。TCM 患者级记录需授权访问，Git 和公开构建产物中均不包含这些记录。获得授权后，将输入放在 `examples/data/private/TCMRecord.csv`，即可在本地复现 TCM 图。仅使用公开材料也可复现 COVID 案例并运行基于合成数据的 TCM 转换测试。[项目说明](README_zh.md) · [数据可用性](examples/data/README.md)

使用 Node.js 26 或更高版本，在仓库根目录运行下列命令。将已获授权的 TCM 文件放入指定位置后运行 `npm run figures:tcm`。出图命令会先构建分析包，并将结果写入 `artifacts/figures/`。

```sh
npm ci
npm run figures:covid
npm run figures:covid-bandwidth
npm run figures:tcm
```

运行 `npm run dev` 可启动本地交互界面，支持带宽调整、时间筛选和类别聚焦。公开应用支持示意数据和 COVID 数据。本地开发会话在具备授权输入时也可以展示 TCM 数据。案例脚本可生成 COVID 局部 SVG，以及独立的 TCM 密度和生存函数 SVG，供放大检查。[交互和导出说明](README_zh.md) · [出图入口](scripts/figures/generate-example-common.ts)

### 5. 实测性能

仓库记录了一组在 Windows 和 Node.js 24.22.1 下进行的历史优化对比。两个版本使用相同的归一化输入、$\beta=0.30$ 及调试输出。分析耗时为顺序运行三次的中位数，不含文件解析。优化后的分析时间包含输入快照准备。初始 SVG 列是优化后版本单独进行的一次 jsdom 测量，包含 SVG 路径和 DOM 创建，不含浏览器布局与绘制。实测结果对应表中的数据规模。[测量条件与结果](docs/performance.md)

| 数据集 | 层数 × 时间点数 | 测度成分数 | 优化前分析（ms） | 优化后分析（ms） | 优化后初始 SVG（ms） |
| --- | ---: | ---: | ---: | ---: | ---: |
| 示意数据 | 3 × 220 | 27,720 | 1,949 | 1,219 | 45 |
| COVID 案例 | 4 × 79 | 20,841 | 2,693 | 1,642 | 56 |
| 合成点质量数据 | 1 × 135 | 52,920 | 4,207 | 469 | 16 |

## Author checks before submission / 作者提交前核对

- **Review access / 审稿访问。** Replace the acceptance-only sentence after verifying that reviewers can open a revision-pinned archive with the code, lockfile, public inputs, and reproduction instructions. Once verified, use “The source code, public case inputs, and reproduction instructions are available to reviewers at [verified archive URL]. The patient-level TCM records require authorized access.” 如审稿要求匿名，使用符合要求的匿名快照。验证审稿人可以访问后，再替换正文中接收后才公开的表述并填写真实链接。交互补充材料若采用在线演示，也应验证实际链接及其数据范围。[正文可用性表述](../Latex/6a9e786935d944458dd2c075/main_rev1.tex#L218)
- **Teaser and composite case figures / 导览及案例拼版。** Record the settings for the teaser's base render and archive the editable compositions and source SVGs corresponding to the final PDFs. Include the method illustration's $\beta=0.25$, simplified branches, and deformation multiplier in its reproduction notes. Teaser 已定位到 Draw.io 源与底图，实际导出设置仍待确认。案例复现包应同时归档最终拼版、其底图和生成配置。方法示意另注明 $\beta=0.25$、双带简化及形变倍数。[Teaser 源文件](../Draw/teaser/teaser_v2.drawio) · [方法示意 notebook](../Draw/illustration_overview/draw.ipynb)
- **Tennessee in Figure 3 / 图 3 的 Tennessee 案例。** The current generated metrics at 2 April 2022 give two detected modes with masses of approximately 98.7% and 1.3%. Check the final figure against that export before saying the branches merged. If the current export is used, describe the distribution as dominated by a single mode, with a small secondary mode. 当前生成指标在 2022 年 4 月 2 日仍检出两个模态，质量分别约为 98.7% 和 1.3%。若最终图采用该导出，可将“合并为单一模态”改为“由单一模态主导，另有一个小的次模态”。[正文案例解读](../Latex/6a9e786935d944458dd2c075/main_rev1.tex#L527) · [本地案例指标](artifacts/figures/covid-metrics.csv#L11)
- **Equations and references / 公式与参考文献。** The existing build log reports an overfull equation at source line 404 and repeated `equation.4` hyperlink destinations. Review the modal mass, branch thickness and separation displays, which combine equation labels with `\nonumber`, as well as the CCDF label inside an unnumbered display. Check equation numbers and links in the final PDF. All 35 distinct citation keys in the existing `.aux` are present in the `.bib`. Verify the final bibliographic metadata for the Forecast Hub dataset, TCM cohort source and PID reference. 现有日志显示第 404 行公式超宽及重复的公式链接锚点。最终排版时核对模态质量、分支厚度、分离度及 CCDF 公式的编号与跳转。已有编译产物中的 35 个不同引用键均存在于 `.bib`，定稿时仍需核对关键数据与方法文献的书目信息。[LaTeX 日志](../Latex/6a9e786935d944458dd2c075/main_rev1.log#L829) · [参考文献库](../Latex/6a9e786935d944458dd2c075/2026vis_streamgraph.bib)
