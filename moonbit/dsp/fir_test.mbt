///|
test "half-band symmetry, delay and minimum record" {
  let p : @dsp.FirPlan = { factor: 4, taps: 31, pass: 0.8, cyclic: false, }
  let n = @dsp.minimum_input(p)
  assert_true(@dsp.decimate(@dsp.zeroes(n - 1), p) is None)
  let y = @dsp.decimate(FixedArray::make(n, 1.0), p).unwrap()
  assert_eq(y.delay, 45)
  assert_eq(y.samples.length(), 64)
  for v in y.samples {
    assert_true((v - 1.0).abs() < 1.0e-12)
  }
  assert_true(y.times(1000000.0, 1.0e20, 4) is None)
  assert_true(@dsp.halfband(62) is None)
  let h = @dsp.halfband(127).unwrap()
  assert_eq(h[63], 0.5)
  for k in 0..<63 {
    assert_eq(h[k], h[126 - k])
  }
}

///|
test "cyclic records must have complete stages" {
  let p : @dsp.FirPlan = { factor: 4, taps: 63, pass: 0.9, cyclic: true, }
  assert_true(@dsp.decimate(@dsp.zeroes(1023), p) is None)
  let data = @dsp.decimate(@dsp.zeroes(1024), p).unwrap()
  assert_eq(data.first, 0)
  assert_eq(data.counts[0], 512)
  assert_eq(data.counts[1], 256)
}

///|
test "decimated FFT selects a resolvable carrier and preserves the time origin" {
  let auto : @dsp.FirPlan = { factor: 0, taps: 31, pass: 0.5, cyclic: true, }
  let x = FixedArray::make(1024, 0.1)
  let p = auto.resolve(4.5)
  assert_eq(p.factor, 4)
  assert_eq(p.resolve(8).factor, 4)
  let first = p.filter(x, 1024, -1, "Hann", 1).unwrap()
  assert_eq(first.rate_hz, 256.0)
  assert_eq(first.times[0], -1.0)
  assert_eq(first.times[255], -1.0 / 256.0)
  assert_eq(first.window, "Hann")
  assert_eq(first.osr, 2.0)
  assert_true(first.in_band)
  for f in [0.999, 64.0, 128.0, 0.0 / 0.0] {
    assert_false(p.filter(x, 1024, -1, "Hann", f).unwrap().in_band)
  }
  let crop = { ..p, cyclic: false, }
    .filter(x, 1024, 1, "Rectangular", 5)
    .unwrap()
  assert_eq(crop.times[0], 1.0 + 45.0 / 1024.0)
  assert_eq(crop.window, "BH7")
}

///|
test "plan errors preserve short input, period and clock failures" {
  let p : @dsp.FirPlan = { factor: 4, taps: 63, pass: 0.8, cyclic: true, }
  let x = @dsp.zeroes(256)
  assert_true(p.run(@dsp.zeroes(255)) is Err(IncompletePeriod))
  assert_true(p.run(@dsp.zeroes(252)) is Err(ShortRecord(256)))
  assert_true({ ..p, factor: 0, }.run(x) is Err(UnsetFactor))
  assert_true({ ..p, factor: 3, }.run(x) is Err(InvalidFilter))
  assert_true(p.filter(x, 0.003, 0, "BH7", 1) is Err(LowRate))
  assert_true(p.filter(x, 1.0e9, 1.0e15, "BH7", 1) is Err(InvalidTimes))
}
