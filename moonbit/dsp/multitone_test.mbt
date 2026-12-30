///|
test "two known carriers, independent 3rd order estimate and collisions" {
  let p : @dsp.SpectrumConfig = {
    n: 8192,
    fs: 8192000.0,
    window: "Hann",
    osr: 1.0,
    orders: 5,
    search: Full,
    guard_bins: 0,
    radius: 2,
    frames: 1,
  }
  let a = @dsp.analyze(@dsp.two_tone(), p).unwrap()
  let plan : @dsp.TonePlan = {
    auto: true,
    frequencies: [],
    band: "nyquist",
    low: 0.0,
    high: 0.0,
    radius: -1,
    count: 2,
  }
  let band = @dsp.tone_bounds(a.df, 0, a.last, a.half, 2, plan)
  guard @dsp.measure_tones(a.power, p.fs, p.n, p.window, band, plan) is Ok(m) else {
    fail("two tones should resolve")
  }
  assert_true((m.imd3 + 78.0).abs() < 0.001)
  assert_true((m.imd2 + 87.0).abs() < 0.001)
  let overlap = { ..plan, auto: false, frequencies: [1001000.0, 1002000.0], }
  assert_true(
    @dsp.measure_tones(a.power, p.fs, p.n, p.window, band, overlap) is Err(_),
  )
}

///|
test "partially edited tone plans are bounded before resolving carriers" {
  let p : @dsp.TonePlan = {
    count: 2,
    auto: true,
    frequencies: [],
    band: "nyquist",
    low: 0,
    high: 0,
    radius: -1,
  }
  assert_true(p.valid())
  assert_true({ ..p, auto: false, frequencies: [10.0, 15.0], }.valid())
  assert_false({ ..p, frequencies: [-1.0], }.valid())
  assert_false({ ..p, radius: 65, }.valid())
  assert_false({ ..p, count: 9, }.valid())
  assert_false({ ..p, band: "unknown", }.valid())
}
