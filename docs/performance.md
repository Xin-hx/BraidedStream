# Performance

## Case study benchmark for Section 4.3

The benchmark runs the complete normalized inputs of both paper examples through the published package entry points. The COVID-19 case uses the four state series and all 79 weekly target dates. The TCM case uses all 63 ordinal visits. These are the full computation and SVG display ranges, including the times outside the published figure crops.

| Case | Categories | Time points | Populated cells | Unique members | Members per cell | Member observations | Measure components |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| COVID-19 | 4 | 79 | 316 | 27 models | 4–10 | 2,718 | 20,841 |
| TCM | 24 | 63 | 1,512 | 33 patients | 1–33 | 13,584 | 3,393 |

A cell is one category at one time point. All cells are populated in both cases. Unique members count distinct forecast model names or patient IDs over a full case. Member observations sum the number of participating members across cells. Each COVID forecast member supplies multiple quantiles that the converter reconstructs as probability measure components. Equal TCM dose values within a cell are merged into a single point mass, including zero doses.

### Measurement protocol

- Windows 11 build 26300, Intel Core i7-11800H at 2.30 GHz, 32 GiB RAM, headless Chromium 153.0.8010.12, and Node.js 24.22.1 as the harness. The measured package code and SVG renderer both run in Chromium.
- Both modes use the wiggle baseline, bandwidth ratio 0.30, envelope and branching enabled, and debug output disabled. The renderer uses smooth contours, envelope and representative strokes, and a 1,180 × 620 CSS pixel viewport at device scale factor 1.
- Input order uses the converted dataset's layer sequence and sets `computeTpid: false`, which skips depth computation. TPID order computes depths and uses the package's center-out order. Each trial creates a fresh one-shot pipeline and a fresh attached SVG. Within each case the two modes run in alternating order, with two warm-ups and nine measured runs per mode.
- **Computation** starts with the normalized input and includes input validation and preparation, KDE and branch analysis, optional TPID, and layout geometry. **SVG construction** covers the synchronous renderer, including interpolation, path construction, and DOM insertion. **Browser rendering** starts once computation returns and ends on the second animation-frame callback after SVG insertion, allowing an intervening frame. Every timed SVG is checked for finite path coordinates, expected layer count, and visible size.
- **Time to chart** combines computation and browser rendering from the same trial. The reported medians are calculated per metric, so the sum of component medians may differ from the median total. The scope is one full-range chart from normalized data. It excludes source I/O and conversion, page startup, worker messaging, and the auxiliary density and survival plots. The frame endpoint measures the delay through a browser rendering opportunity, including frame scheduling.

### Results

All timings are in milliseconds, shown as median [first quartile, third quartile].

| Case | Order | Computation | Browser rendering | Time to chart |
| --- | --- | ---: | ---: | ---: |
| COVID-19 | Input | 817.4 [806.9, 819.0] | 48.3 [43.4, 52.6] | 865.7 [850.3, 870.9] |
| COVID-19 | TPID | 1,678.8 [1,673.5, 1,692.7] | 45.6 [41.2, 48.9] | 1,720.7 [1,715.5, 1,738.8] |
| TCM | Input | 38.1 [34.8, 43.0] | 93.1 [83.4, 99.6] | 133.6 [117.5, 134.2] |
| TCM | TPID | 376.2 [356.5, 381.5] | 90.0 [87.4, 103.8] | 467.2 [466.3, 482.5] |

| Case | Order | Validation, preparation, KDE and branches | TPID | Layout geometry and diagnostics | SVG construction |
| --- | --- | ---: | ---: | ---: | ---: |
| COVID-19 | Input | 816.7 [806.4, 818.7] | Skipped | 0.5 [0.4, 0.7] | 33.9 [32.8, 36.5] |
| COVID-19 | TPID | 830.5 [823.9, 832.7] | 852.0 [844.6, 854.5] | 0.5 [0.4, 0.7] | 34.4 [31.3, 37.3] |
| TCM | Input | 36.9 [33.5, 39.2] | Skipped | 1.9 [1.3, 2.6] | 85.6 [77.0, 88.7] |
| TCM | TPID | 36.1 [35.8, 38.4] | 336.3 [321.1, 343.2] | 2.2 [1.5, 2.2] | 79.6 [75.3, 87.1] |

TPID compares every category pair at each shared time point, including self-pairs. The cost of each comparison also depends on the distributions and their numerical integration. Despite having fewer cells, COVID-19 has more input measure components and takes longer in both computation modes. TCM takes longer to display the full SVG in both modes. These are timings for two case workloads on one system.

### Reproduction

```sh
npm ci
npx playwright-core install chromium
npm run benchmark:performance
```

Place the authorized clinical source at `examples/data/private/TCMRecord.csv` or set `TCM_BENCHMARK_FILE` to its local path. Set `BENCHMARK_CHROMIUM` to the executable path to use an installed Chromium build. The script runs Chromium offline and writes aggregate workload statistics, timings, and environment metadata to `artifacts/performance/results.json`, with individual trials in `artifacts/performance/trials.csv`.

## Historical package performance changes

The density-gradient feature has been removed from the app, pipeline output and SVG renderer. Layer colors remain configurable with `palette`, `colorOverrides` and `layers[].color`.

## Computation and scheduling

- `runPipeline(dataset, options)` remains the one-shot entry point. `preparePipeline(dataset).run(options)` owns a validated snapshot and caches raw statistics plus the latest bandwidth's KDE and TPID analysis. Baseline, ordering and debug changes only rebuild layout. Replacing the dataset requires a new prepared pipeline; returned results must be treated as immutable.
- Raw quantiles share a sorted sweep of atoms and interval endpoints: `O(C log C + Q log Q)` for C components and Q queries, rather than repeatedly scanning all components at each coordinate. Compensated accumulation preserves weighted jumps and plateaus. Extreme interval densities use direct CDF inversion to avoid floating-point overflow/underflow.
- TPID retains its original pair-specific Simpson nodes and triangular pair iteration. Survival evaluations at identical nodes are shared within each time point; caches are released before advancing to the next time. No approximate KDE or common-grid quadrature is introduced.
- Examples and custom datasets parse/analyze in browser Workers. Each analysis worker registers data once, then accepts options without cloning the dataset again. It retains at most one active request and the newest waiting request. Replaced requests reject with `AbortError`; dataset replacement and unmount terminate the worker. Bandwidth sliders commit on release.

## Rendering

The renderer retains keyed SVG marks and caches coordinates, interpolated geometry and path strings. Color and focus changes do not rewrite path data. Decoration toggles reuse geometry. Main-chart coordinates are shared with hit testing; unrelated options no longer redraw the overview.

Smoothing samples follow pixel spacing with a maximum of 32 subdivisions per interval. Observed points, missing boundaries and separate interval paths remain intact. Interpolation evaluates its known time interval directly, removing the previous repeated linear lookup. Streamgraph omits branch/gap arrays unless representative strokes need them. Pointer events coalesce per animation frame, nearest-time lookup uses binary search, and unchanged focus skips full-mark highlighting.

## Measurements

Local Windows / Node 24.22.1 comparison against the `ui-dev` branch before this change. Both implementations used the same normalized inputs, beta 0.3, debug enabled and density gradients disabled. Analysis figures are medians of three sequential runs per dataset, excluding file parsing; the new total includes snapshot preparation. These are diagnostic measurements, not cross-device latency guarantees.

| Dataset | Shape | Previous analysis | New analysis | Cached sine layout | Cached alphabetical layout |
| --- | --- | ---: | ---: | ---: | ---: |
| Illustration | 3 layers × 220 times, 27,720 components | 1,949 ms | 1,219 ms | 3.11 ms | 1.87 ms |
| COVID selection | 4 layers × 79 times, 20,841 components | 2,693 ms | 1,642 ms | 1.60 ms | 1.00 ms |
| Synthetic atoms | 1 layer × 135 times, 52,920 components | 4,207 ms | 469 ms | 0.68 ms | 0.57 ms |

Ranking and observed branch counts matched the previous implementation. Compared raw summaries and envelope coordinates differed by at most `5.83e-11` for COVID, and zero for the illustration and synthetic cases. Existing analytic, translated-support, near-half-mass and local real-data regressions remain part of the test suite.

Single jsdom SVG measurements, including path creation and DOM work but excluding browser layout/paint:

| Dataset | Previous initial SVG | New initial SVG | Previous color update | New color update |
| --- | ---: | ---: | ---: | ---: |
| Illustration | 282 ms | 45 ms | 269 ms | 3.8 ms |
| COVID selection | 266 ms | 56 ms | 218 ms | 3.7 ms |
| Synthetic atoms | 36 ms | 16 ms | 25 ms | 1.8 ms |

A production-build smoke test in headless Chrome exercised example loading, worker analysis, palette/node reuse, slider commit, hover, both visualization methods, COVID switching and a local synthetic CSV import. It reported approximately 1,461 ms for initial illustration parsing/analysis, 2.9 ms for a cached baseline layout, and 1,583 ms for COVID parsing/analysis. During a 1,083 ms bandwidth recomputation, a 20 ms main-thread timer fired 54 times and the Long Tasks observer recorded no task over 50 ms in that interval. Initial startup did contain two long tasks (68 and 63 ms). Worker timings exclude message transport and browser rendering.

No Canvas/FFT migration or approximate integration was needed. Large layer counts still incur pairwise TPID work, and SVG complexity still grows with visible data and branch count; browser frame-rate and memory scaling at extreme sizes have not been characterized.
