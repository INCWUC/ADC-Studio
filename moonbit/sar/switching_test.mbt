///|
test "conservation of charge for each switch position and both supplies" {
  let c = {
    ..@sar.default_config(),
    sections: 3,
    top: 2.3,
    bridgePar: 0.25,
    bottom: 5.0,
  }
  let a = @sar.build(c, c.seed).unwrap()
  for s in ["conventional", "vcm", "mcs", "mono", "split", "custom"] {
    for x in [0.0, 0.15, 0.5, 0.77, 1.0] {
      let result = @sar.switching(a, s, x, true)
      assert_eq(result.rows.length(), a.n)
      for row in result.rows {
        let q = row.charge
        assert_true((q[0] + q[1] + q[2]).abs() < 1.0e-8)
        assert_true((row.energy - c.vref * (q[2] + 0.5 * q[1])).abs() < 1.0e-9)
      }
      assert_eq(@sar.switching(a, s, x, false).energy, result.energy)
    }
  }
}
