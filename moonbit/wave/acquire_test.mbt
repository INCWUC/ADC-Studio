///|
fn plan() -> @wave.SamplePlan {
  {
    sampling: "grid",
    mode: "volt",
    bits: 8,
    fs: 1.0e6,
    skip: 0,
    stride: 1,
    phaseSec: 0.0,
    threshold: 0.5,
    falling: false,
    logic: 0.5,
    twos: false,
    offset: 0.0,
    normalizedBy: 1.0,
  }
}

///|
fn ramp() -> @wave.Trace {
  let t = FixedArray::makei(129, fn(i) { i.to_double() })
  let v = FixedArray::makei(129, fn(i) { i.to_double() / 128.0 })
  { name: "P", t, v, scale: 1.0e-6, hold: false, low: 0.0, high: 1.0, }
}

///|
test "fractional sample instant and held digital control" {
  let w = ramp()
  let s = { ..plan(), phaseSec: 0.5e-6, }
  let times = @wave.timeline([w], None, s, 0.0, 128.0e-6, 1.0e-18)
  let a = @wave.acquire([w], s, times, 1.0e-18)
  assert_true((a.samples[73] - 73.5 / 128.0).abs() < 1.0e-14)
  let held = @wave.acquire([{ ..w, hold: true, }], s, times, 1.0e-18)
  assert_true((held.samples[73] - 73.0 / 128.0).abs() < 1.0e-14)
  let negative = { ..w, v: FixedArray::make(129, 0.25), }
  let diff = @wave.acquire(
    [w, negative],
    { ..s, mode: "diff", },
    times,
    1.0e-18,
  )
  assert_true((diff.samples[73] - (73.5 / 128.0 - 0.25)).abs() < 1.0e-14)
  let preview = @wave.preview(
    [w],
    s,
    false,
    times,
    a.samples,
    52,
    52.0e-6,
    66.0e-6,
    1.0e-18,
  )
  assert_eq(preview.points[3].v, a.samples[55])
  assert_eq(preview.points[3].raw, a.samples[55])
}

///|
test "two's complement, parallel decisions and invalid samples" {
  let w = ramp()
  let s = { ..plan(), mode: "bits", bits: 2, sampling: "rows", twos: true, }
  let waves = [
    { ..w, v: FixedArray::make(129, 1.0), },
    { ..w, v: FixedArray::make(129, 0.0), },
  ]
  let pair = FixedArray::from_array(waves[:])
  let t = @wave.timeline(pair, None, s, 0.0, 128.0e-6, 1.0e-18)
  let data = @wave.acquire(pair, s, t, 1.0e-18)
  assert_eq(data.samples[0], -1.0)
  pair[0].v[32] = 0.0 / 0.0
  let bad = try {
    ignore(@wave.acquire(pair, s, t, 1.0e-18))
    false
  } catch {
    @wave.UndefinedValue("P", 33, _) => true
    _ => false
  }
  assert_true(bad)
}

///|
test "edge polarity, analog crossing time, row bounds" {
  let w = ramp()
  let clk = { ..w, v: FixedArray::makei(129, fn(i) { (i % 2).to_double() }), }
  let s = { ..plan(), sampling: "edge", }
  let t = @wave.timeline([w], Some(clk), s, 0.0, 128.0e-6, 1.0e-18)
  assert_eq(t.times.length(), 64)
  assert_eq(t.times[0], 0.5e-6)
  let falling = @wave.timeline(
    [w],
    Some(clk),
    { ..s, falling: true, },
    0.0,
    128.0e-6,
    1.0e-18,
  )
  assert_eq(falling.times[0], 1.5e-6)
  assert_eq(@wave.lower([1.0, 1.0, 2.0], 1.0, true), 2)
  assert_eq(@wave.lower([1.0, 1.0, 2.0], 1.0, false), 0)
}

///|
test "selected time bounds and limited random access preview" {
  let a = ramp()
  let result = @wave.capture([a], None, plan(), None, None)
  assert_eq(result.timing.times.length(), 129)
  assert_eq(result.preview_range(-5).unwrap().start, 0)
  assert_eq(result.preview_range(1.0e26).unwrap().start, 116)
  assert_eq(@wave.chosen_length(129, 0), 128)
  assert_eq(@wave.chosen_length(129, -1), 129)
  assert_true(
    @wave.check_selection({ ..plan(), mode: "diff", }, [1, 1], 0) != "",
  )
  let outside = try {
    ignore(@wave.capture([a], None, plan(), Some(-0.001), None))
    false
  } catch {
    @wave.Outside(_, _) => true
    _ => false
  }
  assert_true(outside)
}
