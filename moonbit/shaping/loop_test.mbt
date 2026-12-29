///|
test "all nine loop policies retain physical DAC and support deterministic replay" {
  let c = @sar.default_config()
  let a = @sar.build(c, c.seed).unwrap()
  for
    arch in [
      "SAR", "EF1", "EF2", "EF3", "CIFF", "CIFF2", "Hybrid", "Passive", "Custom",
    ] {
    let p = {
      ..@shaping.defaults(),
      architecture: arch,
      n: 4096,
      warm: 256,
      shared: true,
      thermal: true,
    }
    let r = @shaping.run_loop(p, a)
    for k in [0, 7, 187, 4095] {
      let v = r.input[k] + r.ef[k] + r.ci[k]
      let rows = @shaping.replay(p, a, k, v)
      let mut mask = 0
      for i in 0..<rows.length() {
        mask = mask | (rows[i].decision << i)
      }
      assert_eq(mask, r.masks[k])
      assert_eq(rows[a.n - 1].dac + 0.5, r.dac[k])
    }
  }
}

///|
test "first order shaping and pole safety" {
  let config = { ..@shaping.defaults(), architecture: "EF1", leak: 0.0, }
  let t = @shaping.theory(config, 8, 1.0).unwrap()
  assert_eq(t.peak, 2.0)
  let bad = { ..config, architecture: "CIFF", gain: 2.0, }
  let c = @sar.default_config()
  let problem = try {
    ignore(@shaping.run_loop(bad, @sar.build(c, c.seed).unwrap()))
    false
  } catch {
    @shaping.Limit(_) => true
  }
  assert_true(problem)
}
