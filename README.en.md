# ADC Studio v0.17.10

[Download the standalone HTML](https://github.com/INCWUC/ADC-Studio/releases/download/v0.17.10/ADC-Studio-v0.17.10.html) and open it in Chrome or Edge. The 27 tools run locally, including the embedded examples and bibliography. [中文说明](README.md)

This release builds on the first MoonBit milestone on the original MIT-licensed ADC Studio repository. The [library](moonbit) covers FFT and spectral metrics, linearity, transient waveform parsing, SAR calibration, noise shaping, digital filtering and benchmarking. The [browser workspace](browser) compiles to JavaScript. React, file and worker adapters, some experiment pages and export code still use TypeScript.

## Try it

Follow [six reproducible workflows](docs/scenarios.en.md) or run `npm run scenarios` after installing the build dependencies. The checks cover three Cadence exports, EOC timing, PVT, calibration, noise shaping, decimation and the survey.

1. Import `examples/ViVA_DOUT_EOC.vcsv` with automatic mapping. The 12 lanes yield 1,024 samples at 10 MS/s. A Hann FFT gives approximately 73.83 dB SNDR.
2. Open the delay scan and run the built-in EOC example. Select a stable point and inspect the resampled spectrum.
3. Load the five built-in PVT cases, select valid rows and send them to the performance map. Switch the reference and export the comparison.

These are synthetic fixtures. The migration tests do not require running Cadence or MATLAB.

See [source counts, commit history and numerical tolerances](docs/verification.en.md).

## Build and compare

Use Node.js 24 and the [MoonBit toolchain](https://www.moonbitlang.com/download/) on PATH. CI pins moonc 1.0.0-rc3+59b6157b9.

```sh
npm ci
npm run test:moon
npm run test:library
npm run build
npm run verify
```

The [public API examples](moonbit/README.mbt.md) are tested in a clean directory against the locally packaged module by `npm run test:library`. This command does not upload to mooncakes.io.

The browser tests need Chrome or Edge. Set `CHROME_PATH` if necessary. In a full Git clone, run `npm run test:parity` and `npm run test:views` to compare against commit `a774b904544961c79f38d927d23903051eb636c4`. The standalone source archive has no Git history. See [LICENSE](LICENSE) and [Survey attribution](data/SURVEY-LICENSE).
