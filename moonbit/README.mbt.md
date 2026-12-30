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

### From waveform text to a spectrum

Import `incwuc/adc_studio/wave` as `@wave` alongside the root module. Supply the nominal sample rate in Hz. Inspect the suggested mode, column indices, clock and thresholds before applying the plan to unfamiliar data. The browser rounds displayed thresholds to six significant digits. The library keeps the suggested full precision unless the caller overrides it.

```mbt test
///|
test "read a time-stamped bus and measure its tone" {
  let csv = StringBuilder()
  csv.write_string("time_ns,DOUT<11:0>")
  for i in 0..<256 {
    let x = @math.sin(2.0 * @math.PI * 13.0 * i.to_double() / 256.0)
    let word = (2048.0 * (1.0 + 0.8 * x)).floor().to_int()
    csv.write_string("\n" + (100 * i).to_string() + "," + word.to_string())
  }
  let file = @wave.parse(csv.to_string(), "auto")
  let selected = file.suggest(10.0e6).unwrap()
  let channels = selected.prepare(file.cols)
  let captured = channels.sample()
  let record = @adc_studio.Record::from_capture(captured)
  let measurement = record.spectrum(256)
  assert_eq(measurement.peak, 13)
  assert_true(measurement.sndr > 65.0)
}
```

For edge-triggered data, a selected channel list holds the raw signal and clock references. To change the acquisition delay to 50 ns, construct `{ ..selected, plan: { ..selected.plan, phaseSec: 50.0e-9, } }` before calling `prepare`. The `sample` result includes conversion times, clipping counts and interpolation diagnostics. Check them before interpreting the FFT. `Record::from_capture` reuses the sample buffer. It does not resample or correct clock jitter.

### Fit and validate on separate records

In a package importing `incwuc/adc_studio/sar` as `@sar`, create a network from its decision weights. Train with a voltage reference, then reconstruct both spectra from one independent decision matrix. The RMS values describe the training fit. The two SNDR measurements describe validation.

```mbt test
///|
test "validate SAR calibration on a separate sine record" {
  let c = @sar.default_config()
  let network = @sar.build(c, c.seed).unwrap()
  let train = @sar.records(network, 8192, false).unwrap()
  let validation = @sar.records(network, 8192, true).unwrap()
  let result = @sar.evaluate(network, train, validation, false).unwrap()
  assert_eq(result.training_count, 8192)
  assert_true(result.rms < result.raw_rms)
  assert_eq(result.window, "Rectangular")
  assert_eq(result.raw.length(), result.corrected.length())
}
```

For files, use `network.decisions(file.cols, training=true)` on the parsed training data and `training=false` on the separate validation data. The training file must include VIN. D1 is the first physical comparison. A final DOUT code cannot recover redundant decisions. Pass `true` as the last argument to `@sar.evaluate` for the external Hann-window measurement.

### Simulate and decimate

Add `incwuc/adc_studio/shaping` and `incwuc/adc_studio/dsp` to the same package imports. The default EF2 configuration uses a 16 MHz clock. This example discards FIR transients and measures the surviving record at 1 MHz with a 400 kHz analysis band.

```mbt test
///|
test "EF2 waveform, half-band decimation and filtered FFT" {
  let p = @shaping.defaults()
  let c = @shaping.array_config(p, @sar.default_config())
  let network = @sar.build(c, c.seed).unwrap()
  let signal = @shaping.run_loop(p, network)
  let plan : @dsp.FirPlan = { factor: 16, taps: 127, pass: 0.8, cyclic: false, }
  let y = plan
    .filter(signal.samples, c.fs * 1.0e6, 0, p.win, signal.fin)
    .unwrap()
  assert_true(y.in_band)
  assert_eq(y.data.first, 945)
  assert_eq(y.data.samples.length(), 906)
  let record : @adc_studio.Record = {
    samples: y.data.samples,
    rate_hz: y.rate_hz,
  }
  let result = record.spectrum(
    906,
    window=y.window,
    osr=y.osr,
    frequency_hz=signal.fin,
  )
  assert_eq(result.reason, "")
  assert_true((result.sndr - 99.08459).abs() < 0.001)
}
```

The implementation uses the original input sample rate to compensate time stamps. The post-filter band can differ from the original analysis band. Always compare like bandwidths before attributing an SNDR change to filtering.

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
