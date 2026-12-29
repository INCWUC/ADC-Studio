///|
test "probe preserves the deterministic decisions and DAC center at both ends of a record" {
  let p = {
    ..@shaping.defaults(),
    n: 4096,
    warm: 256,
    shared: true,
    noise: 0.1,
    architecture: "Hybrid",
  }
  let c = { ..@sar.default_config(), offset: 0.037, }
  let a = @sar.build(c, c.seed).unwrap()
  let run = @shaping.run_loop(p, a)
  let points = run.landmarks()
  assert_true(points.peak >= 0)
  for r in run.residue {
    assert_true(r.abs() <= run.residue[points.peak].abs())
  }
  for i in [0, points.peak, p.n - 1] {
    let v = run.probe(p, a, i).unwrap()
    assert_eq(v.index, i)
    assert_eq(v.steps.length(), a.n)
    assert_eq(v.steps[a.n - 1].dac + 0.5, run.dac[i])
    for k in 0..<a.n {
      assert_eq(v.steps[k].decision, (run.masks[i] >> k) & 1)
      assert_eq(v.margins[k] >= 0.0, v.steps[k].decision == 1)
    }
  }
  assert_true(run.probe(p, a, -1) is None)
  assert_true(run.probe(p, a, p.n) is None)
  let sample = { ..run, residue: [1.0, -2.0, 2.0, 0.0], flags: [0, 0, 2, 4], }
  assert_eq(sample.landmarks().peak, 1)
  assert_eq(sample.landmarks().fault, 2)
}

///|
test "plain SAR is flat on the display grid and first order reaches 6.02 dB at Nyquist" {
  let base = @shaping.defaults()
  let flat = @shaping.transfer({ ..base, architecture: "SAR", }).magnitude()
  assert_eq(flat.length(), 1025)
  for v in flat {
    assert_eq(v, 0.0)
  }
  let ef = @shaping.transfer({ ..base, architecture: "EF1", leak: 0.0, }).magnitude()
  assert_true((ef[1024] - 6.020599913279624).abs() < 1.0e-10)
  assert_true(ef[0] < -80.0)
}
