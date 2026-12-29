///|
test "ideal binary SAR transfer and the interval walk agree on each code" {
  let w = @sar.weights(8, 0)
  let init = @sar.default_config()
  for sections in 1..<4 {
    let c = {
      ..init,
      bits: 8,
      weights: w,
      trim: FixedArray::make(8, 0.0),
      pattern: FixedArray::make(8, "mono"),
      sigma: 0.0,
      tau: 0.0,
      sections,
      correction: { weights: w, bias: 0.0, },
    }
    let a = @sar.build(c, 11).unwrap()
    let stats = @sar.transfer(a, c.correction).unwrap()
    assert_eq(stats.missing, 0)
    assert_eq(stats.reversals, 0)
    for k in 0..<256 {
      let r = @sar.convert(a, k.to_double() + 0.5, None, None)
      assert_eq(r.code, k)
      assert_eq(@sar.reconstruct(r.mask, c.correction), k.to_double())
      assert_true((stats.width[k] - 1.0).abs() < 1.0e-9)
    }
  }
}

///|
test "seed replay and validation" {
  let c = @sar.default_config()
  assert_true(@sar.build({ ..c, sections: 0, }, 1) is None)
  assert_true(@sar.build({ ..c, weights: [], }, 1) is None)
  let a = @sar.build(c, 43).unwrap()
  let b = @sar.build(c, 43).unwrap()
  assert_eq(a.p.caps[0], b.p.caps[0])
  let mut calls = 0
  let result = @sar.convert(
    a,
    735.2,
    Some(fn(step) { if step.trial >= 0.0 { calls = calls + 1 } }),
    Some(fn() { 0.0 }),
  )
  assert_eq(calls, a.n)
  assert_eq(result.word, @sar.reconstruct(result.mask, c.correction))
  assert_true(@sar.transfer(a, { weights: [], bias: 0.0, }) is None)
  assert_eq(@sar.yield_trial({ ..c, seed: 100000000, }, 1).unwrap().seed, 1)
}
