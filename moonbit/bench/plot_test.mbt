///|
test "Survey log viewport rejects missing power and identifies off-screen targets" {
  let view : @bench.Viewport = {
    width: 375,
    height: 315,
    log_y: true,
    zoom: true,
    factor: 2,
    focus: 100.0,
  }
  let a : @bench.Observation = { x: 100.0, y: 1.0, }
  let b : @bench.Observation = { x: 300.0, y: 1.0, }
  let d = @bench.plot(
    [a, b, { x: 20.0, y: 0.0, }],
    [a, a, b, { x: 110.0, y: @double.not_a_number, }],
    view,
  )
  assert_eq(d.samples.length(), 1)
  assert_eq(d.markers.length(), 2)
  assert_eq(d.status[2], "图外")
  assert_eq(d.status[3], "缺功耗")
  assert_eq(d.x_step, 2)
  assert_eq(d.x_ticks[2], 100.0)
  assert_eq(d.labels[0].cx, d.labels[1].cx)
  assert_true(d.labels[0].x != d.labels[1].x || d.labels[0].y != d.labels[1].y)
}

///|
test "Empty plot and a single point have finite scales" {
  let view : @bench.Viewport = {
    width: 720,
    height: 420,
    log_y: false,
    zoom: false,
    factor: 2,
    focus: 0.0,
  }
  let empty = @bench.plot([], [], view)
  assert_true((empty.y)(0.0).is_finite())
  assert_true((empty.x)(1.0).is_finite())
  let one = @bench.plot([], [{ x: 1.0, y: 50.0, }], view)
  assert_eq(one.markers[0].cy, one.bottom)
  assert_eq(one.markers[0].cx, one.left)
}
