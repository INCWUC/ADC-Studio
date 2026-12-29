///|
test "incomplete segments and ties" {
  let a : @dsp.Segment = {
    index: 3,
    start: 300,
    dc: 0,
    clip: 0,
    peak: 51,
    freq: 1000,
    level: 0,
    sndr: 68,
    reason: "",
  }
  let other : @dsp.Segment = { ..a, index: 4, freq: 1001, sndr: 78, level: 2, }
  let bad : @dsp.Segment = { ..a, index: 5, reason: "overlap", sndr: 20, }
  let row = @dsp.stability([a, bad, other, { ..a, index: 6, }], 2.0)
  assert_eq(row.incomplete, 1)
  assert_eq(row.freq, 0.5)
  assert_eq(row.sndr, 10.0)
  assert_eq(row.level, 2.0)
  assert_eq(row.worst.unwrap(), 3)
  assert_true(@dsp.stability([bad], 1.0).worst is None)
  assert_true(@dsp.stability([a], 1.0).level.is_nan())
}

///|
test "opposite rails and a sustained top code" {
  let a = @dsp.rail_runs([-1.0, 1.0, -1.0, 1.0, 0.0], 12)
  assert_eq(a.hits, 4)
  assert_eq(a.longest, 1)
  assert_false(a.suspect)
  let b = @dsp.rail_runs([0, 0.99999, 1, 1, 0], 12)
  assert_eq(b.longest, 3)
  assert_true(b.suspect)
  assert_false(@dsp.rail_runs([], 12).suspect)
}

///|
test "only isolated peaks exceed a mask-adjusted threshold" {
  let f : @dsp.Tone = {
    order: 1,
    bin: 42,
    freq: 420,
    db: 0,
    dbc: 0,
    inside: true,
    overlap: false,
    edge: false,
    empty: false,
  }
  let h : @dsp.Tone = { ..f, order: 2, bin: 84, freq: 840, db: -68, dbc: -68, }
  let s : @dsp.Spur = { order: 0, bin: 310, freq: 3100, db: -70, dbc: -70, }
  let a = @dsp.peak_checks([f, h], [s], 2, 100, -100, 1.5, 10)
  assert_true(a.second)
  assert_false(a.third)
  assert_true(a.nonharmonic)
  assert_false(@dsp.peak_checks([f, h], [], 2, 85, -100, 1.5, 10).second)
  assert_false(@dsp.peak_checks([f, h], [], 2, 100, -80, 1.5, 10).second)
  let t : @dsp.Trend = { groups: 6, slope: 12, fit: 0.8, }
  assert_true(
    @dsp.shape_evidence([], [], 64, 0, 2, 1, t, 1, 10, false) is Some(_),
  )
  assert_true(@dsp.shape_evidence([], [], 64, 0, 2, 1, t, 1, 10, true) is None)
  assert_true(
    @dsp.shape_evidence([], [], 64, 0, 2, 1, t, 1, 9.99, false) is None,
  )
}
