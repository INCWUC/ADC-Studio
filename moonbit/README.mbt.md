# ADC Studio for MoonBit

A reusable library for characterizing ADCs and exploring SAR and noise-shaping designs. The library builds without React, a browser, user data or network access. Source and provenance are in [ADC Studio](https://github.com/INCWUC/ADC-Studio).

Import `incwuc/adc_studio` in a MoonBit project that has the module available. In the following example the package alias is `@adc_studio`. All inputs to `Record::spectrum` are uniformly spaced. Rates and frequencies are in Hz. The peak amplitude of a full-scale sine is one.

```mbt test
///|
test "read signed codes" {
  let r = @adc_studio.Record::from_codes(
    [0.0, 127.0, 128.0, 255.0],
    8,
    1.0e6,
    encoding=TwosComplement,
  )
  assert_eq(r.samples[0], 0.0)
  assert_eq(r.samples[2], -1.0)
  assert_eq(r.samples[3], -1.0 / 128.0)
}
```

Use `OffsetBinary` (default), `SignedInteger` or `TwosComplement` for 1–32 bit codes. The raw waveform importer separately accepts 1–24 bit digital signals. Code zero in offset binary maps to −1, with a step of 2 / 2ᴺ.

```mbt test
///|
test "locate the fundamental of a periodic record" {
  let samples = FixedArray::makei(1024, fn(i) {
    0.8 * @math.sin(2.0 * @math.PI * 83.0 * i.to_double() / 1024.0)
  })
  let input : @adc_studio.Record = { samples, rate_hz: 10.0e6, }
  let fft = input.spectrum(1024)
  assert_eq(fft.peak, 83)
  assert_eq(fft.df, 9765.625)
}
```

Review `reason`, clipping and mask overlap before interpreting a metric. Noise or distortion below the numerical limit is not evidence of physical performance. The optional `frequency_hz` specifies a known input. With `osr > 1` the default search is in band. The band edge is Fs / (2 × OSR).

| Package | Scope |
| --- | --- |
| `dsp` | FFT plans, periodic windows, linear power averaging, masks, spectral diagnostics, multitone and half-band FIR |
| `wave`, `mat` | Streaming text and real MAT v5 matrices, conversion timelines, bit lanes, preview, clock alignment |
| `linearity`, `design` | Code density, DNL/INL, coherent sampling, capacitor networks, noise and power budgets |
| `sar`, `shaping` | SAR decisions, switching, calibration, yield and NS-SAR loops |
| `bench`, `literature` | PVT summaries, delay plateaux, workpoint comparison, classification and search |
| `plot`, `figure`, `netlist`, `report` | Curve geometry, SVG/PDF, Spectre export and tables |
| `session` | Project blocks, sample validation and immutable record state |

The package is MIT-licensed. It does not bundle survey records or the offline application. Run `moon test --target js` and `moon test --target wasm-gc` in the module directory. The offline UI uses the JavaScript backend.
