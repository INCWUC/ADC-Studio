///|
test "scope breaks at NaN, keeps narrow pulse, interpolates edges" {
  let lane : @wave.Lane = {
    t: [],
    v: FixedArray::make(100, 0.0),
    scale: 1.0,
    digital: true,
    hold: false,
    threshold: 0.5,
  }
  lane.v[20] = 1.0
  lane.v[51] = 0.0 / 0.0
  let bucket = @wave.display_indices(lane, 0.0, 99.0, 3.0)
  assert_true(bucket.iter().any(fn(x) { x == 20 }))
  assert_true(bucket.iter().any(fn(x) { x == 51 }))
  assert_eq(lane.value(19.75), 0.75)
  let gap = @wave.margins([lane], 20.0)
  assert_eq(gap[0], 0.5)
  assert_eq(gap[1], 0.5)
  assert_true(lane.value(103.0).is_nan())
}
