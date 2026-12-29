///|
fn defaults() -> @linearity.Options {
  {
    bits: 3,
    mode: "ramp",
    fit: "end",
    span: 2.0,
    center: 0.0,
    known: true,
    peak: 1.0,
    dnlLimit: 1.0,
    inlLimit: 1.0,
    offsetLimit: 2.0,
    gainLimit: 2.0,
  }
}

///|
test "ramps, suspect threshold and coverage" {
  let c = FixedArray::make(8, 16.0)
  let ideal = @linearity.measure(c, defaults(), true).unwrap()
  assert_eq(ideal.dPeak, 0.0)
  assert_eq(ideal.iPeak, 0.0)
  assert_true(ideal.dnl[0].is_nan())
  c[2] = 0.0
  c[3] = 32.0
  let gap = @linearity.measure(c, defaults(), true).unwrap()
  assert_eq(gap.suspect[0], 2)
  assert_eq(gap.dnl[2], -1.0)
  assert_true(gap.qualified)
  c[0] = 0.0
  let partial = @linearity.measure(c, defaults(), true).unwrap()
  assert_false(partial.qualified)
  assert_true(partial.offset.is_nan())
  assert_true(@linearity.measure([], defaults(), true) is None)
  c[1] = -1.0
  assert_true(@linearity.measure(c, defaults(), true) is None)
}

///|
test "population variance and clipped rails" {
  let c = @linearity.histogram([-2.0, 0.0, 1.1, 0.0], 3).unwrap()
  assert_eq(c[4], 2.0)
  assert_eq(c[0], 1.0)
  assert_eq(c[7], 1.0)
  let r = @linearity.measure(c, { ..defaults(), mode: "dc", }, true).unwrap()
  assert_eq(r.mean, 3.75)
  assert_true((r.sigma * r.sigma - 6.1875).abs() < 1.0e-10)
  assert_true(r.dPeak.is_nan())
  assert_true(@linearity.histogram([], 32) is None)
}
