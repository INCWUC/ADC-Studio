///|
test "yield priority and completed-prefix statistics" {
  let a : @sar.Trial = {
    seed: 11,
    pass: true,
    missing: 0,
    reversals: 0,
    dnl: 0.32,
    inl: 0.42,
  }
  let trials : FixedArray[@sar.Trial] = [
    a,
    { ..a, seed: 12, pass: false, dnl: 2.1, },
    { ..a, seed: 13, pass: false, missing: 1, dnl: 1.0, },
    { ..a, seed: 14, pass: false, reversals: 1, },
  ]
  let result = @sar.yield_report(trials)
  assert_eq(result.passed, 1)
  assert_eq(result.ordered[0].seed, 13)
  assert_eq(result.ordered[1].seed, 14)
  assert_eq(result.ordered[3].seed, 11)
  assert_eq(trials[0].seed, 11)
  assert_eq(result.bins[15], 1.0)
  assert_eq(result.missing, 1)
  assert_eq(@sar.yield_report([]).passed, 0)
}
