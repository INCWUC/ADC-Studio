# Verifying the MoonBit migration

[中文](verification.md) · [Overview](../README.en.md) · [Six workflows](scenarios.en.md) · [Full diff](https://github.com/INCWUC/ADC-Studio/compare/v0.8.0...v0.17.10)

## Provenance and scope

The starting point is this repository's [v0.8.0 TypeScript and React implementation](https://github.com/INCWUC/ADC-Studio/tree/a774b904544961c79f38d927d23903051eb636c4). It already included acquisition, spectral analysis, SAR design, literature tools and multi-design comparisons. The migration retains the original Git history, [MIT license](../LICENSE) and [Murmann survey license](../data/SURVEY-LICENSE). New work includes MoonBit implementations, library APIs, browser interaction, offline startup, compatibility checks and test infrastructure. AI assisted with implementation, tests and documentation. Existing features and third-party records predate this work.

The source snapshot is [v0.17.10](https://github.com/INCWUC/ADC-Studio/tree/0f0ecbe4e446aca4badaba77cd04dee8e5dcd93f). The range from v0.8.0 contains 107 non-merge commits. Across `moonbit browser src tests scripts .github`, Git reports 407 files changed, 57,613 insertions and 23,109 deletions. These figures include tests and refactoring. The measurement scripts shipped in v0.17.9. Run `npm run stats` for the checked-out commit.

## Reproduction

For the history-dependent comparisons, use a full clone containing the v0.8.0 objects and release tags. The standalone source ZIP supports the build, unit tests and six workflows without Git history. Install Node.js 24, MoonBit and Chrome or Edge. Set `CHROME_PATH` if the browser is in a custom location.

```sh
npm ci
node scripts/source-stats.mjs v0.8.0
node scripts/source-stats.mjs v0.17.10
npm run stats
git log --reverse --format="%h %aI %s" v0.8.0..HEAD
git diff --shortstat v0.8.0..v0.17.10 -- moonbit browser src tests scripts .github
git diff v0.8.0..HEAD -- .gitattributes LICENSE
npm run test:moon
npm run test:library
npm run test:parity
npm run test:views
npm run scenarios
```

The [source counter](../scripts/source-stats.mjs) reads Git objects for the specified commit. Working-tree line endings, caches and uncommitted changes do not affect it. The root license and `.gitattributes` were unchanged.

| Category | Files | Bytes |
| --- | ---: | ---: |
| Portable module in `moonbit/` | 85 | 406,750 |
| Browser module in `browser/` | 138 | 776,133 |
| Production MoonBit subtotal | 223 | 1,182,883 |
| TypeScript and TSX implementations in `src/` | 62 | 166,550 |
| MoonBit tests, counted separately | 63 | 93,848 |
| CSS, declarations, export templates and maintenance scripts | 32 | 296,227 |

Production code includes non-test `.mbt` files and TS, TSX and JS implementation files under `src/`. The MoonBit portion rose from zero at v0.8.0 to 1,182,883 of 1,349,433 bytes (**87.658%**). Reassigning 10,841 bytes in 253 literal `#|` lines to JavaScript with the same denominator yields **86.854%**. Extending the file-based denominator to include the last row yields **71.879%**. Tests, data, images, compiled HTML, historical archives and documentation are outside these ratios. GitHub uses a separate, cached, repository-wide language classification. The application sources in v0.18.0 retain the same production counts. Run the counter at that tag for the expanded total, which includes new distribution scripts. Source bytes do not measure feature completeness.

## Numerical and browser comparisons

The v0.17.10 checks ran on 2026-12-30 with Windows, Node.js 24.15.0 and moonc 1.0.0-rc3+59b6157b9. The [reference builder](../tests/reference.mjs) loads the original v0.8.0 source from Git and bundles it in memory. The [comparison harness](../tests/parity.mjs) passes identical inputs to the two implementations. The [Linux run](https://github.com/INCWUC/ADC-Studio/actions/runs/52683023656) on Node.js 24.22.3 matched the Windows error table and all six workflow results. Finite numbers satisfy `abs(new − old) ≤ atol + rtol × abs(old)`. Nonfinite values must match as NaN or the same signed infinity. Array lengths and object fields are checked separately.

Across 109 groups the harness compared 11,333,420 numbers including 534,924 nonfinite values, and 312,924 other scalars. Counts include intermediate results for the same waveform. Only the NS-SAR sample state group showed a nonzero difference, with a maximum of 6.939 × 10⁻¹⁸. A zero records an observed result on these inputs. It makes no bitwise guarantee for other engines or datasets.

| Report key | Numeric comparisons | atol | rtol | Max. absolute error |
| --- | ---: | ---: | ---: | ---: |
| `window radii` | 5 | 0 | 0 | 0 |
| `complex FFT` | 544,960 | 1e-9 | 1e-12 | 0 |
| `spectrum dB` | 214,410 | 1e-7 | 1e-12 | 0 |
| `power bins` | 214,410 | 1e-14 | 1e-12 | 0 |
| `dynamic metrics` | 3,720 | 1e-9 | 1e-12 | 0 |
| `histograms` | 399,768 | 0 | 0 | 0 |
| `static linearity` | 2,399,023 | 1e-10 | 1e-12 | 0 |
| `Cadence records` | 9,048 | 1e-13 | 1e-13 | 0 |
| `scope channel grids` | 202,868 | 0 | 0 | 0 |
| `calibration weights` | 52 | 1e-10 | 1e-12 | 0 |
| `calibration spectra` | 395,184 | 1e-7 | 1e-12 | 0 |
| `delay sweep` | 292 | 1e-9 | 1e-12 | 0 |
| `PVT corners` | 295 | 1e-9 | 1e-12 | 0 |
| `FIR outputs` | 517,698 | 1e-13 | 1e-12 | 0 |
| `intermodulation` | 840 | 1e-8 | 1e-12 | 0 |
| `NS-SAR sample state` | 811,296 | 1e-10 | 1e-12 | 6.939e-18 |
| `NS-SAR matched records` | 49,648 | 1e-7 | 1e-12 | 0 |
| `Murmann classification and links` | 6,940 | 0 | 0 | 0 |
| `ADCP Float64 round-trip` | 142,426 | 0 | 0 | 0 |

- `test-results/parity.json` contains every group, tolerance and maximum error. `test-results/scenarios.json` contains workflow measurements. The [main-branch checks](../.github/workflows/verify.yml) retain both reports and a source inventory for 14 days.
- Each of JS and Wasm GC ran 138 MoonBit workspace tests. A separate directory receives the local `moon package` output. The 5 runnable README examples, waveform test and SAR file test bring this isolated run to 145 tests per backend. The latter two tests read five archived fixtures. The browser app runs on JS.
- The [offline comparison](../tests/view-parity.mjs) opens the old and new files in separate contexts in the same browser, then checks 231 states, text values and downloads after normalizing expected version changes. It does not require identical pixels. A navigation check in v0.15.2 acted before a screen transition finished. The [failed run](https://github.com/INCWUC/ADC-Studio/actions/runs/52672677811) remains available. The [v0.16.0 check](https://github.com/INCWUC/ADC-Studio/actions/runs/52673608155) waits for the destination view.
- The fixtures include synthetic signals and published literature data. No private netlists, Cadence simulator, physical mobile device or MATLAB installation were used. Chromium emulated the mobile viewports. Independent NumPy checks are separate from the legacy comparisons above.

## v0.18.0 exported data and offline checks

The full run used `npm run verify:full` with `ADC_MAT_TEST=1`. Python 3.12.7, NumPy 1.26.4, SciPy 1.13.1, Matplotlib 3.9.2, openpyxl 3.1.5 and Pillow 10.4.0 processed actual browser downloads. The scripts independently compute reference values. This table is separate from the legacy implementation comparison.

| Check | Maximum absolute difference | Script threshold |
| --- | ---: | ---: |
| [Four 10,001-point BH7 frames, 5,000 non-DC bins](../tests/verify_exports.py) | 3.28e-7 dB | 1e-4 dB |
| [SNDR at 36 delay positions and 5 PVT corners](../tests/verify_v03.py) | 3.15e-11 dB | 1e-8 dB |
| [Sine density DNL and INL](../tests/verify_v04.py) | 9.84e-13 LSB | 1e-9 LSB |
| [Netlist weights and calibration coefficients](../tests/verify_v05.py) | 3.00e-10 and 5.42e-11 LSB | 1e-8 LSB |
| [Loop state and SNDR for 98,304 decisions](../tests/verify_v06.py) | 0 LSB and 7.27e-11 dB | 1e-8 LSB and 1e-7 dB |
| [Four FIR stages, valid and cyclic modes](../tests/verify_v06.py) | 1.11e-15 FS | 2e-14 FS |
| [Per-frame SNDR for four 1,001-point frames](../tests/verify_v061.py) | 6.03e-12 dB | 1e-7 dB |

[Layout checks](../tests/layout.mjs) covered 27 pages, 11 viewport sizes and 2 themes for 594 combinations. The [large-record check](../tests/large.mjs) exercised a 1,048,576-row import, a 1,048,575-point BH7 transform, decimation and a 128-frame project round trip. In one local run, loading and preview took 839 ms, confirmation through FFT paint took 530 ms, and the odd-length transform updated the view in 1,981 ms. Timings vary with browser and hardware.

An isolated offline install of the locked npm dependencies and a clean build reproduced all 666,422 bytes of the HTML. Browser verification used synthetic input. SciPy generated and verified MAT files. MATLAB, Verilog-A and Spectre exports were not executed in their respective runtimes.

## Selected changes

| Commit | Implementation |
| --- | --- |
| [5625a4c](https://github.com/INCWUC/ADC-Studio/commit/5625a4c7aaae5c61b3061af06e9eeeadcd7c5057) | Workspace and ADC code conversions in the existing repository |
| [982ad62](https://github.com/INCWUC/ADC-Studio/commit/982ad62b88cdfdd1ab2c6927c3bd50f52ff20f3b) | Radix-2 and Bluestein FFT plans |
| [b632d71](https://github.com/INCWUC/ADC-Studio/commit/b632d710b7de7ed3f5185485e9baae3a18d83527) | Periodic windows, power averaging, masks and dynamic metrics |
| [a4970ad](https://github.com/INCWUC/ADC-Studio/commit/a4970ad6eef6ff8f7d82ed2de0f9c1536328246e) | Histograms, DNL, INL and missing codes |
| [16beb4e](https://github.com/INCWUC/ADC-Studio/commit/16beb4e1a7f06dcf5bab562cca4398137e9dcd93) | Half-band FIR and cascaded decimation |
| [47682ab](https://github.com/INCWUC/ADC-Studio/commit/47682ab014de3a0c2c3f1d8d94a683392163d08d) | Spectre, shared and paired ViVA axes, streaming VCSV |
| [925019f](https://github.com/INCWUC/ADC-Studio/commit/925019f4068108a46a29676d6df41b14d15b9c01) | Edges, parallel bit lines, sampling times and preview |
| [cad5b54](https://github.com/INCWUC/ADC-Studio/commit/cad5b54195e994942762863933efc4dc9fe558dc) | Differential CDAC, SAR decisions, transfer curves and yield |
| [8f2a608](https://github.com/INCWUC/ADC-Studio/commit/8f2a608e72506e9402a673edde2b5200407b574f) | Packed SAR decisions, Householder QR and LMS |
| [f602aae](https://github.com/INCWUC/ADC-Studio/commit/f602aaeb2b376ed6f0ab5f21f0ac40ccbbe5fe7f) | Pinned compiler, GitHub Actions and numerical regression |
| [fc61201](https://github.com/INCWUC/ADC-Studio/commit/fc612019a3ba56cc0f32e9b08503396aeac059b9) | Stable sampling intervals and PVT statistics |
| [94b9a54](https://github.com/INCWUC/ADC-Studio/commit/94b9a54a9db83af08f54c175fc1454cd7bf8cb27) | Nine NS-SAR architectures and reproducible noise replay |
| [fab08af](https://github.com/INCWUC/ADC-Studio/commit/fab08af1c166670fc779e43f3d654900cc283daf) | Murmann classification, filters and design comparisons |
| [6ccf1ca](https://github.com/INCWUC/ADC-Studio/commit/6ccf1ca09435ce6a19c57221a30133ac6ef28d5c) | Spectrum editor, frame navigation and applied settings |
| [64c005f](https://github.com/INCWUC/ADC-Studio/commit/64c005fceee91f87e2074fee8af33fc3670c93fe) | MoonBit offline decoder and size guards |
| [4144be9](https://github.com/INCWUC/ADC-Studio/commit/4144be9e6cb2b5ee9ddeb0d4e8ef7cd99ae8f8a4) | Workbench state and cross-page actions |
| [e96d5dc](https://github.com/INCWUC/ADC-Studio/commit/e96d5dc7b4e781c8a4ec817116435ebbf4dd02fb) | Waveform-to-spectrum API and isolated package tests |
| [8716b8a](https://github.com/INCWUC/ADC-Studio/commit/8716b8aaee2d7619be8f9e01d004de570d749678) | Time compensation and post-filter measurements |
| [3467890](https://github.com/INCWUC/ADC-Studio/commit/34678903d7709538827063cb449a0e2aca0ab1db) | Independent time axes for SAR top-plate alignment |
| [91cd17d](https://github.com/INCWUC/ADC-Studio/commit/91cd17d265385fc811994f9a6e7257d1d724c71f) | PVT snapshots and reference ordering |
| [c777149](https://github.com/INCWUC/ADC-Studio/commit/c77714968f1dbad9b40ed3d9b3da2ead61c48903) | Project blocks and reference validation |
| [140eb96](https://github.com/INCWUC/ADC-Studio/commit/140eb9630788d9b1de9f8d92110aff84309edffa) | Portable SAR file calibration and runnable EF2 examples |
| [ab15fff](https://github.com/INCWUC/ADC-Studio/commit/ab15fff52e0fcdbf32959a1f9891f169321f369c) | Reproducible source counts, per-group tolerances and browser regression in CI |
| [0f0ecbe](https://github.com/INCWUC/ADC-Studio/commit/0f0ecbe4e446aca4badaba77cd04dee8e5dcd93f) | Shared window radii and consistent simulation metadata |

The [complete main history](https://github.com/INCWUC/ADC-Studio/commits/main/) continues beyond this snapshot. Event organizers determine which commits qualify.
