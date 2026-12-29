///|
test "replay an individual Monte Carlo array" {
  let p : @design.ArrayPlan = {
    bits: 8,
    cu: 2,
    sigma: 0.5,
    parasitic: 1,
    seed: 11,
    label: "B3",
    percent: 1.5,
    t: "split",
  }
  let results = @design.mismatch(p, 64).unwrap()
  let single = { ..p, seed: 54, }
  let a = single.build().unwrap()
  assert_eq(results.inl[43], @design.absolute_peak(a.inl))
  assert_eq(results.dnl[43], @design.absolute_peak(a.dnl))
  assert_true(@design.mismatch(p, 0) is None)
  assert_true(@design.mismatch(p, 1025) is None)
}
