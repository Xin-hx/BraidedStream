# BraidedStream

[简体中文](README_zh.md)

- `packages/braided-stream` is a standalone TypeScript and D3 package for distribution analysis, streamgraph layout, and SVG rendering.
- `app` is a Vue 3 web application built on the package for importing data and exploring streamgraphs.

## Quick start with the D3 package

Pack the library from this repository using Node.js 24.22.1 and npm.

```sh
npm ci
npm pack --workspace braided-stream
```

In a separate TypeScript project with a bundler such as Vite, install the generated tarball and D3. Replace the path with the location of your tarball.

```sh
npm install /path/to/braided-stream-0.1.0.tgz d3@^7.9.0
npm install -D @types/d3
```

Add the SVG and script to your HTML page.

```html
<svg id="chart" role="img" aria-label="Braided streamgraph"></svg>
<script type="module" src="/src/main.ts"></script>
```

Add the following to `src/main.ts`. Each category has a probability distribution at each time point. The chart runs the analysis when it receives the dataset directly.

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

### Configure the chart

To customize the chart, replace `const chart = braidedStream()` in the quick-start example with the following.

```ts
const chart = braidedStream()
  .braidOptions({ envelope: true, branching: false, bandwidthRatio: 0.4 })
  .renderOptions({ width: 1000, height: 500, palette: 'tableau10' });
```

**Analysis and layout options** passed to `braidOptions()`. The exported `BraidedStreamOptions` type describes the four resolved settings in `result.options`. The caller-facing `BraidOptions` makes them optional and adds the remaining options below.

| Option | Behavior |
| --- | --- |
| `bandwidthRatio` | Positive, finite KDE bandwidth multiplier for the raw standard deviation. Defaults to `0.3`. |
| `envelope` | Enables envelope deformation. Defaults to `true`. |
| `branching` | Splits each band into distribution modes. Defaults to `true`. |
| `debug` | Includes per-time-point diagnostic values in the result. Defaults to `false`. |
| `baselineMode` | Selects `wiggle` (default) or `sine`. |
| `layoutOrder` | Bottom-to-top category IDs, each listed once. Defaults to TPID order, or input order when TPID is disabled. |
| `computeTpid` | Defaults to `true`. Set it to `false` to skip TPID. |
| `onPhase` | Optional callback receiving `analysis` and `tpid` at the end of those phases. |

**Rendering options** passed to `renderOptions()`.

- `width`, `height`, and `margin` define the SVG layout.
- `start` and `end` select an inclusive range of zero-based time indices. `formatTimeTick` formats time labels.
- `layers` provides category metadata as `{ id, color? }[]`. `palette` accepts `reference`, `tableau10`, `set2`, or `paired`. `colorOverrides` maps category IDs to custom colors, and `highlightLayer` highlights one category.
- `smoothContours`, `showYAxis`, `showEnvelopeStroke`, and `showRepresentativeStroke` control the contours, axis, and outlines. `showTimeCell` and `showBranchStroke` apply with branching enabled.

The optional `streamTimeFilter().options(...)` configures the time overview. It accepts `width`, `margin`, `start`, `end`, `formatTimeTick`, `layers`, `palette`, and `colorOverrides`. Its `layoutOrder` can reorder or select a subset of the computed layers.

### Run the analysis pipeline

Use `runPipeline(dataset, options)` for a one-off layout. It accepts the same options as `braidOptions()`. To draw a precomputed result, bind `{ dataset, result }` to a chart configured only with rendering options.

```ts
import { runPipeline } from 'braided-stream/core';

const result = runPipeline(dataset, { baselineMode: 'sine' });
chart.destroy(select(svg));
select(svg).datum({ dataset, result }).call(braidedStream());
```

For repeated layouts, use `preparePipeline(dataset).run(options)` to reuse analysis at the same bandwidth.

### Visual encoding

The horizontal axis shows time and color identifies the category. Band thickness encodes the distribution's median. The envelope reflects deviations below and above that median. Branches represent distribution modes, with thickness allocated according to their probability mass.

## Use and deploy the web app

Explore the Illustration and COVID examples or import CSV, XLSX, or JSON in the browser. Use the time overview to select a window, hover to inspect distributions, and use the legend to sort, recolor, focus, or remove categories from the current view. The app can export the chart as SVG.

From the repository root, start the development server and open the URL it prints.

```sh
npm ci
npm run dev
```

Build and preview the production app.

```sh
npm run build
npm run preview
```

Deploy the contents of `app/dist` to a static host. For a project subpath such as GitHub Pages, build with a relative base before deploying the same folder.

```sh
npm run build:package
npm run build --workspace @braided-stream/app -- --base=./
```
