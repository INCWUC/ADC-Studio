///|
fn config() -> @dsp.SpectrumConfig {
  {
    n: 1024,
    fs: 1024000.0,
    window: "Hann",
    osr: 1.0,
    orders: 5,
    search: Full,
    guard_bins: 0,
    radius: 2,
    frames: 1,
  }
}

///|
test "thermal-free coherent tone with a known second harmonic" {
  let p = config()
  let x = FixedArray::makei(1024, fn(i) {
    let t = 2.0 * @math.PI * 53.0 * i.to_double() / 1024.0
    0.6 * @math.sin(t) + 0.00006 * @math.sin(2.0 * t)
  })
  let s = @dsp.analyze(x, p).unwrap()
  assert_eq(s.peak, 53)
  assert_true((s.sndr - 80.0).abs() < 1.0e-8)
  assert_true((s.thd + 80.0).abs() < 1.0e-8)
  assert_true((s.sfdr - 80.0).abs() < 1.0e-8)
  assert_true((s.enbw - 1.5).abs() < 1.0e-12)
  assert_eq(s.spurs[0].order, 2)
}

///|
test "invalid input cannot pollute subsequent frame energy" {
  let x = FixedArray::make(128, 1.0)
  let acc = @dsp.Averager::new(64, 2, "Hann").unwrap()
  assert_true(acc.finish() is None)
  assert_true(acc.push(x, 65) is None)
  assert_true(acc.push(x, 0) is Some(_))
  x[64] = 0.0 / 0.0
  assert_true(acc.push(x, 64) is None)
  x[64] = 1.0
  assert_true(acc.push(x, 64) is Some(_))
  assert_true(acc.push(x, 0) is None)
  assert_eq(acc.finish().unwrap()[0], 0.0)
  assert_true(@dsp.taper("bogus", 128) is None)
}

///|
test "unresolved and invalid measurements are distinct" {
  let x = @dsp.zeroes(1024)
  let p = config()
  let result = @dsp.analyze(x, p).unwrap()
  assert_eq(result.reason, "数据没有交流分量")
  assert_true(result.sndr.is_nan())
  assert_true(@dsp.analyze(x, { ..p, frames: 0, }) is None)
  assert_true(@dsp.analyze(x, { ..p, osr: 100.0, }) is None)
  assert_true(@dsp.analyze(x, { ..p, search: Manual(0.0), }) is None)
  assert_true(@dsp.analyze(x, { ..p, n: 3, }) is None)
}

///|
test "default integration radii for all periodic windows" {
  assert_eq(@dsp.window_radius("Hann"), 2)
  assert_eq(@dsp.window_radius("Hamming"), 2)
  assert_eq(@dsp.window_radius("Blackman-Harris"), 4)
  assert_eq(@dsp.window_radius("BH7"), 7)
  assert_eq(@dsp.window_radius("Rectangular"), 0)
}
