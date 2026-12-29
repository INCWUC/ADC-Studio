///|
test "fit rejects singular training and improves the training residual" {
  let c = @sar.default_config()
  let a = @sar.build(c, c.seed).unwrap()
  let train = @sar.records(a, 8192, false).unwrap()
  let validation = @sar.records(a, 8192, true).unwrap()
  let fitted = @sar.solve(a, train).unwrap()
  assert_true(@sar.rms(train, fitted) < @sar.rms(train, c.correction))
  assert_true(@sar.rms(validation, fitted) < @sar.rms(validation, c.correction))
  assert_true(
    @sar.calibrate(a, { ..train, masks: FixedArray::make(8192, 0), }) is None,
  )
  assert_true(@sar.solve(a, { ..train, x: [], }) is None)
}

///|
test "three fit modes use the same decision matrix" {
  for mode in ["lms", "gain", "manual"] {
    let c = { ..@sar.default_config(), fit: mode, }
    let a = @sar.build(c, 15).unwrap()
    let r = @sar.records(a, 4096, false).unwrap()
    let coef = @sar.calibrate(a, r).unwrap()
    assert_true(coef.valid(a.n))
    assert_eq(@sar.reconstruct_samples(a, r, coef).length(), 4096)
  }
}
