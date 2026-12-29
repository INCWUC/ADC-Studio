# ADC Studio — measurement library

The reusable signal processing library in [ADC Studio](https://github.com/INCWUC/ADC-Studio).
The browser and numerical tests use the same implementation. All APIs use SI units unless otherwise indicated.

```mbt check
test {
  assert_eq(@dsp.offset_code(0.0,12),2048.0)
}
```

MIT. This source package does not include survey data, browser dependencies or private waveforms.
