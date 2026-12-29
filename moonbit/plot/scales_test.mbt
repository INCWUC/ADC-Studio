///|
test "downsampling preserves spikes, dips and missing intervals" {
  let nan = @double.not_a_number
  let spans = @plot.columns([0, 9, -5, 1, nan, nan, nan, nan, 4], 4)
  assert_eq(spans.length(), 3)
  assert_eq(spans[0].high, 9.0)
  assert_eq(spans[0].low, -5.0)
  assert_false(spans[1].low.is_finite())
  assert_eq(spans[2].index, 8)
  assert_eq(spans[2].low, 4.0)
  assert_eq(@plot.columns([1], 0).length(), 0)
}

///|
test "cursor inverse respects half-slot bar centers" {
  let base : @plot.Scale = {
    n: 256,
    left: 49,
    right: 320,
    top: 29,
    bottom: 255,
    low: -2,
    high: 2,
    start: 0,
    end: 3,
    logarithmic: true,
    bars: false,
  }
  for bars in [true, false] {
    let g = { ..base, bars, }
    for i in 0..<g.n {
      assert_eq(g.index_at(g.x(i.to_double())), i)
    }
    assert_eq(g.index_at(-500.0), 0)
    assert_eq(g.index_at(1000.0), 255)
    assert_eq(g.y(1000.0), 29.0)
    assert_eq(g.y(-1000.0), 255.0)
    assert_true((g.value(1.0) - 1000.0).abs() < 1.0e-9)
  }
  let axis = base.labels(334, [0, 0.05, 0.5, 0.96, 1], fn(_) { "1000.0" })
  assert_eq(axis.length(), 3)
  assert_eq(axis[2].x, 320.0)
}
