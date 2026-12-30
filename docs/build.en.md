# Build, verify and package locally

[中文](build.md) · [Overview](../README.en.md) · [Algorithms](algorithms.en.md) · [Verification](verification.en.md)

## Use the offline app

Save [ADC Studio.html](<../ADC Studio.html>) and open it in Chrome or Edge. All analysis, embedded examples and contextual help work offline. DOI and external literature links require a connection. The UI is in Chinese. Full projects may embed original files. Review their contents before sharing, or save a compact project or a template.

## Build from source

Use Node.js 24, npm and the [MoonBit toolchain](https://www.moonbitlang.com/download/). This build uses moon 0.1.20261218 and moonc 1.0.0-rc3+59b6157b9, an [official release candidate](https://www.moonbitlang.com/blog/moonbit-1-0-rc/). The [CI installer](../scripts/ci-moon.sh) pins the Linux x86-64 compiler and core archives by SHA-256. Put `moon` on PATH. The Node build scripts also accept an executable path via `ADC_MOON`.

Run the commands from a checkout or the extracted source ZIP. The initial npm install usually needs a network connection. In Windows PowerShell, use `npm.cmd` if script execution is restricted.

```sh
node --version
moon version --all
npm ci
npm run check
npm run build
```

Rebuild and refresh the local HTML after changing source. The two modules resolve locally through [moon.work](../moon.work). The build checks that the npm lockfile, both module versions and the browser's library dependency agree.

| Directory | Responsibility |
| --- | --- |
| [moonbit](../moonbit) | Portable algorithms, measurements, literature queries, plot geometry and session models |
| [browser/web](../browser/web) | Typed analysis objects, waveform columns and project validation at the JS boundary |
| [browser/view](../browser/view) | Spectrum, import, SAR, research, reports, navigation and interaction state |
| [browser/react](../browser/react), [browser/format](../browser/format) | React bindings, events and number formatting |
| [browser/boot](../browser/boot) | Offline payload checks and decompression |
| [src](../src) | Type declarations, React mounting and component adapters, browser files and workers, canvas, compression and CSS |
| [scripts](../scripts) | MoonBit compilation, esbuild, data and font packing, examples and distribution tooling |

The [compiler driver](../scripts/moon.mjs) builds three JavaScript entry points and keeps UI dependencies out of the acquisition worker. The [bundler](../scripts/build.mjs) combines the worker, application, fonts, data and styles into one HTML file, checks lossless reconstruction and enforces a 750,000 byte ceiling. Wasm GC is a second test target for the portable library.

## Verification levels

| Command | Coverage |
| --- | --- |
| `npm run test:moon` | MoonBit unit, boundary and invalid-input tests on JS and Wasm GC |
| `npm run test:library` | MIT license and manifest checks, local package extraction, executable README examples and five repository fixtures |
| `npm test` | Numeric, importer, project reference, export, record identity and benchmark regressions |
| `npm run scenarios` | Reproduce [six workflows](scenarios.en.md) from fixtures and deterministic models |
| `npm run verify` | Types and numerical tests, rebuild, 13 browser suites and 27 views × 11 viewport sizes × 2 themes |
| `npm run test:parity`, `npm run test:views` | Numerical and browser comparisons against the v0.8.0 objects in a full Git clone |
| `npm run test:exports` | Independent Python checks of browser downloads. Run `npm run verify` first and keep its outputs |
| `npm run test:large` | Million-row import, odd-length FFT, 128 frames and project restoration after building |
| `npm run test:rebuild` | Install offline, type-check and rebuild in a temporary directory, compare every byte of the HTML. Requires a populated npm cache |
| `npm run stats` | Measure the checked-out Git commit, optionally pass another tag or SHA |
| `npm run test:clean` | Remove selected generated outputs including the local JSON reports |

Browser tests need Chromium, Chrome or Edge. Set `CHROME_PATH` when necessary. Full verification needs Git history, Python and the dependencies below. Use a virtual environment. To exercise SciPy MAT files too, set `$env:ADC_MAT_TEST='1'` in PowerShell or `export ADC_MAT_TEST=1` in a POSIX shell.

```sh
python -m pip install numpy scipy matplotlib openpyxl pillow
npm run verify:full
```

The full run checks formatting and compilation, both targets, the isolated package, browser interaction, reference comparisons, workflows, exported data, the largest FFT and offline reconstruction. [GitHub Actions](../.github/workflows/verify.yml) runs a subset on hosted runners. Successful main runs retain three JSON reports covering source counts, numerical errors and the workflows for 14 days. End users need none of the build dependencies.

## Recreate the downloads

Run `npm run dist -- v0.18.0` from a clone with that tag, or omit the version for HEAD. The command uses the HTML already committed at that revision. It checks the package versions, licenses and ZIP structure, then writes the artifacts into `test-results/dist-v0.18.0/`. Local edits stay outside the distribution. Repeating the command checks existing files and stops on a mismatch. It makes no tag or remote changes.

The Git version and timezone can affect ZIP metadata. Verify the downloaded HTML in PowerShell using `Get-FileHash -Algorithm SHA256 .\ADC-Studio-v0.18.0.html`. Where available, run `sha256sum -c SHA256SUMS.txt` in the download directory to check both files.

## Reusable module

The portable module is named `incwuc/adc_studio`. The library test runs `moon -C moonbit package`, writes a source archive in `_build/publish/` and builds public API examples in a temporary directory. The archive contains MoonBit sources, tests, package and module manifests, the README and MIT license. The browser module is private. The library excludes the survey, local records and the offline UI. See the [executable examples](../moonbit/README.mbt.md) and [official package guide](https://docs.moonbitlang.com/en/latest/toolchain/moon/package-manage-tour.html). The maintainer must confirm ownership of the namespace and availability of the version before any registry publication.

## Updating examples and previews

- `npm run examples` recreates 15 synthetic CSV/VCSV files. Back up any local edits to the fixtures first.
- `node scripts/previews.mjs --check` exercises the 30 screenshots without replacing them. `npm run previews` rebuilds the app and refreshes the tracked images.
- For a survey refresh, start with the [upstream workbook](https://raw.githubusercontent.com/bmurmann/ADC-survey/main/xls/ADCsurvey_rev20260801.xlsx), check column meanings, missing values and the revision, then run `python scripts/survey.py ADCsurvey_rev20260801.xlsx` and rebuild. The [NS-SAR bibliography](../data/NS-SAR-README.md) has separate provenance.
