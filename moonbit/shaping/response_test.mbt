///|
test "repeated zero polynomial and unit gain cancellation" {
  let p = @shaping.preset(2).unwrap()
  assert_true(p.valid())
  let co = @shaping.polynomial(p.zeros)
  assert_eq(co[0], 1.0)
  assert_eq(co[1], -2.0)
  assert_eq(co[2], 1.0)
  assert_eq(@shaping.root_power(p.zeros, p.poles, 0.0), 0.0)
  let r = @shaping.response(p.poles, p.poles, 8.0, 10)
  assert_true((r.peak - 1.0).abs() < 1.0e-12)
  assert_true(@shaping.preset(4) is None)
}

///|
test "closed loop checks feedback bounds" {
  let source = @shaping.feedback([1.0, 0.0], [1.0, 0.0], 8, 16.0, -3.0, 8192).unwrap()
  assert_eq(source.peak, 0.0)
  assert_eq(source.samples.length(), 8192)
  assert_true(@shaping.feedback([1.0], [1.0, 0.0], 8, 8.0, -3.0, 4096) is None)
}
