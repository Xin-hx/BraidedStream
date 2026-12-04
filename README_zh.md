# BraidedStream

[English](README.md)

- `packages/braided-stream` 是可独立调用的 TypeScript 和 D3 包，提供分布分析、河流图布局和 SVG 渲染。
- `app` 是基于该包构建的 Vue 3 网页应用，用于导入数据和交互探索。

## 快速调用 D3 包

使用 Node.js 24.22.1 和 npm，在仓库根目录打包。

```sh
npm ci
npm pack --workspace braided-stream
```

在使用 Vite 等构建工具的独立 TypeScript 项目中，安装生成的包和 D3。将示例路径替换为实际的安装包路径。

```sh
npm install /path/to/braided-stream-0.1.0.tgz d3@^7.9.0
npm install -D @types/d3
```

在 HTML 页面中加入 SVG 容器和入口脚本。

```html
<svg id="chart" role="img" aria-label="Braided streamgraph"></svg>
<script type="module" src="/src/main.ts"></script>
```

将下列代码保存为 `src/main.ts`。每个类别在每个时间点都有一个概率分布。直接将数据传给图表时，图表会运行分析。

```ts
import { select } from 'd3';
import { braidedStream } from 'braided-stream';
import type { InputDataset } from 'braided-stream/core';
import 'braided-stream/style.css';

const dataset: InputDataset = {
  times: ['Day 1', 'Day 2'],
  layers: [
    { id: 'A', measures: [2, 4].map(atoms) },
    { id: 'B', measures: [3, 2].map(atoms) },
  ],
};

function atoms(value: number) {
  return {
    components: [
      { kind: 'atom' as const, value, mass: 0.5 },
      { kind: 'atom' as const, value: value + 1, mass: 0.5 },
    ],
  };
}

const svg = document.querySelector<SVGSVGElement>('#chart')!;
const chart = braidedStream();
select(svg).datum(dataset).call(chart);
```

### 配置图表

需要自定义时，将上例中的 `const chart = braidedStream()` 替换为以下代码。

```ts
const chart = braidedStream()
  .braidOptions({ envelope: true, branching: false, bandwidthRatio: 0.4 })
  .renderOptions({ width: 1000, height: 500, palette: 'tableau10' });
```

**分析和布局参数**通过 `braidOptions()` 传入。公开类型 `BraidedStreamOptions` 描述 `result.options` 中四项已解析的设置。调用时使用的 `BraidOptions` 将这四项设为可选，并提供表中其余参数。

| 参数 | 行为 |
| --- | --- |
| `bandwidthRatio` | 核密度估计带宽相对原始标准差的倍数，取有限正数，默认 `0.3`。 |
| `envelope` | 是否启用包络形变，默认 `true`。 |
| `branching` | 是否按分布的峰拆分图层，默认 `true`。 |
| `debug` | 是否在结果中附带逐时间点的诊断值，默认 `false`。 |
| `baselineMode` | 基线可选 `wiggle`（默认）或 `sine`。 |
| `layoutOrder` | 自底向上指定类别顺序，每个 ID 出现一次。默认使用 TPID 顺序，关闭 TPID 时使用输入顺序。 |
| `computeTpid` | 默认 `true`，设为 `false` 可跳过 TPID。 |
| `onPhase` | 可选回调，在相应阶段结束时收到 `analysis` 和 `tpid`。 |

**渲染参数**通过 `renderOptions()` 传入。

- `width`、`height` 和 `margin` 设置 SVG 布局。
- `start` 和 `end` 指定从 0 开始、包含两端的时间索引范围。`formatTimeTick` 格式化时间刻度。
- `layers` 接收 `{ id, color? }[]` 作为类别元数据。`palette` 可选 `reference`、`tableau10`、`set2` 或 `paired`。`colorOverrides` 按类别 ID 覆盖颜色，`highlightLayer` 高亮指定类别。
- `smoothContours`、`showYAxis`、`showEnvelopeStroke` 和 `showRepresentativeStroke` 控制轮廓平滑、纵轴和描边。`showTimeCell` 和 `showBranchStroke` 在开启分支时生效。

时间概览可通过 `streamTimeFilter().options(...)` 配置，支持 `width`、`margin`、`start`、`end`、`formatTimeTick`、`layers`、`palette` 和 `colorOverrides`。其中 `layoutOrder` 支持对已计算的图层重新排序或选取子集。

### 运行分析 pipeline

用 `runPipeline(dataset, options)` 计算单次布局，接收与 `braidOptions()` 相同的参数。要绘制预计算结果，将 `{ dataset, result }` 绑定到只配置了渲染参数的图表。

```ts
import { runPipeline } from 'braided-stream/core';

const result = runPipeline(dataset, { baselineMode: 'sine' });
chart.destroy(select(svg));
select(svg).datum({ dataset, result }).call(braidedStream());
```

需要重复布局时，用 `preparePipeline(dataset).run(options)` 复用同一带宽下的分析结果。

### 核心视觉映射

横轴表示时间，颜色区分类别。带状图层的厚度编码分布中位数，包络反映中位数上下两侧的偏差。分支表示分布的不同峰，分支厚度按各峰的概率质量分配。

## 使用和部署网页应用

可以浏览 Illustration 和 COVID 示例，也可以在浏览器中导入 CSV、XLSX 或 JSON。通过时间概览选择区间，悬停查看分布详情，在图例中排序、修改颜色、聚焦或移除当前视图中的类别。图表可导出为 SVG。

在仓库根目录启动开发服务器，打开终端显示的地址。

```sh
npm ci
npm run dev
```

构建并预览生产版本。

```sh
npm run build
npm run preview
```

将 `app/dist` 的内容部署到静态托管服务。如果部署在 GitHub Pages 等项目子路径下，先用相对基路径构建，再部署同一目录。

```sh
npm run build:package
npm run build --workspace @braided-stream/app -- --base=./
```
