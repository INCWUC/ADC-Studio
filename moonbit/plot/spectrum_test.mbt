///|
test "FFT viewport round trip across log and linear modes" {
  for log in [false, true] {
    let view = @plot.viewport(900, 380, 0, 524288, None, log, -4.0, 160, -12.0)
    for i in [1, 2, 100, 523, 4000, 98031, 524288] {
      assert_eq(view.index_at(view.bin_x(i)), i)
    }
    let bounds = view.zoom(0.5, 4093, 120).unwrap()
    assert_eq(bounds.lo, 0)
    assert_eq(bounds.hi, 262144)
    assert_true(view.zoom(2.0, 1, 10) is None)
    assert_eq(view.y_ticks().length(), 9)
  }
}

///|
test "selected band clamps at both edges" {
  let p = @plot.viewport(
    320,
    260,
    300,
    500,
    Some({ lo: 0, hi: 600, }),
    false,
    1.0,
    180,
    0.0,
  )
  assert_eq(p.maximum, 20.0)
  assert_eq(p.index_at(2.0), 300)
  assert_eq(p.index_at(1200.0), 500)
  let zoom = p.zoom(0.5, 490, 380).unwrap()
  assert_eq(zoom.hi, 500)
  assert_eq(zoom.lo, 400)
}
