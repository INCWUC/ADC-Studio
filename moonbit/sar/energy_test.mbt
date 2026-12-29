///|
test "code-centre sweep agrees with the full waveform calculation" {
  let c = @sar.default_config()
  let a = @sar.build(c, c.seed).unwrap()
  let m = 1 << c.bits
  for k in [0, 1, m / 4, m / 2, m - 1] {
    let row = @sar.energy_trial(a, k).unwrap()
    let input = (k.to_double() + 0.5) / m.to_double()
    let keys = @sar.switching_policies()
    for i in 0..<keys.length() {
      let trace = @sar.switching(a, keys[i], input, true)
      assert_eq(row[i].energy, trace.energy)
      assert_eq(row[i].error, (trace.code - k).abs())
    }
  }
  assert_true(@sar.energy_trial(a, m) is None)
  assert_true(@sar.energy_stats([])[0].mean.is_nan())
}
