# ADC Studio v0.18.0

[Download the standalone HTML](https://github.com/INCWUC/ADC-Studio/releases/download/v0.18.0/ADC-Studio-v0.18.0.html) · [Source, examples and checksums](https://github.com/INCWUC/ADC-Studio/releases/latest) · [中文说明](README.md)

ADC Studio is a local ADC measurement and design workbench. Open [ADC Studio.html](<ADC Studio.html>) in Chrome or Edge to use 27 tools, examples, embedded fonts and literature data offline. The interface is in Chinese. User files and computation stay in the browser.

[Six reproducible workflows](docs/scenarios.en.md) · [Measurement conventions](docs/algorithms.en.md) · [Build and test](docs/build.en.md) · [Migration evidence](docs/verification.en.md) · [MoonBit examples](moonbit/README.mbt.md)

![Spectrum analysis in the offline workbench](ADC-Studio-Preview.png)

## Try a ViVA import

1. Open **频谱分析 → 导入数据** and choose the built-in **ViVA VCSV** or [ViVA_DOUT_EOC.vcsv](examples/ViVA_DOUT_EOC.vcsv).
2. Confirm 12 data lanes and the EOC rising edge. Choose Hann, 1,024 points, one frame and OSR 1. Click **导入并分析**.
3. Expect 10 MS/s, a fundamental at 810.546875 kHz and SNDR near 73.83 dB. The [Spectre CSV](examples/Spectre_12bit.csv) reconstructs the same 1,024 samples.

The supplied transient files are synthetic. For a circuit simulation, export one transient run and verify time units, conversion edges and code width. Export PSF, PSFXL or a ViVA session to a supported format first. Use `Ctrl+K` to search, **使用说明** for contextual help and `Ctrl+S` to save a project before reloading.

## Workflows

| Task | Tools |
| --- | --- |
| Characterize tones and noise | Arbitrary-length FFT, five windows, power averaging, PSD, frame review, multitone and FIR decimation |
| Inspect sampling and static errors | Scope, CLK/EOC delay sweeps, histograms, DNL, INL and missing-code screening |
| Evaluate SAR and NS-SAR designs | CDAC, switching energy, redundancy, digital calibration, yield, NTF, closed-loop simulation and nonideality sweeps |
| Compare measurements and literature | PVT batches, architecture and rate filters, up to six designs, figures of merit, bibliography and performance map |
| Export and repeat | CSV, JSON, XLSX, SVG, PNG, PDF, HTML reports, full and compact projects, and templates |

[Acquisition](previews/Cadence.png) · [Calibration](previews/SAR-Calibration.png) · [PVT comparison](previews/PVT-Map.png) · [Mobile](previews/Mobile.png) · [Publication graphics](previews/PaperStudio.png)

## Implementation

This is an in-place migration from [v0.8.0](https://github.com/INCWUC/ADC-Studio/tree/v0.8.0). The [portable module](moonbit) handles waveform parsing, analysis, models, project logic and research tools. The [browser module](browser) implements interactive state, views, validation and offline startup with MoonBit's JavaScript backend. [TypeScript and CSS](src) connect React, browser files, workers and rendering. The library also runs tests on Wasm GC.

By Git object bytes, MoonBit accounts for **87.658%** of the production implementations. Reassigning embedded JavaScript binding lines yields **86.854%**. The [verification record](docs/verification.en.md) lists the scope, selected commits, error tolerances and reproduction steps.

## Build

Install Node.js 24 and the [MoonBit toolchain](https://www.moonbitlang.com/download/) with `moon` on PATH. Run the following commands at the repository root.

```sh
npm ci
npm run build
npm run test:moon
npm run test:library
npm run scenarios
```

For full local verification, configure the browser and Python dependencies in the [build guide](docs/build.en.md) and run `npm run verify:full` in a complete clone. Run `npm run dist -- v0.18.0` to recreate the offline HTML, source ZIP and SHA-256 list from a tag locally. See the [continuous integration runs](https://github.com/INCWUC/ADC-Studio/actions/workflows/verify.yml) and [release history](https://github.com/INCWUC/ADC-Studio/releases).

## Data and licensing

Original software and documentation are [MIT-licensed](LICENSE) by INCWUC. B. Murmann's [ADC Performance Survey](data/SURVEY-README.md) retains its [BSD 3-Clause license](data/SURVEY-LICENSE). The application includes 751 operating points and a separate [305-publication NS-SAR bibliography](data/NS-SAR-README.md). A paper may have multiple operating points. Verify the measurement conditions in the source publication. Third-party notices ship in [third_party](third_party) and the offline guide.
