///|
test "grid order, seed wrapping and shared omissions" {
  let p = {
    ..@shaping.defaults(),
    shared: true,
    omit: ["sigma"],
    seed: 100000000,
  }
  let format = fn(x : Double) { x.to_string() }
  let grid = @shaping.scan_points(p, "grid", format)
  assert_eq(grid.length(), 99)
  assert_eq(grid[0].p.gain, 0.6)
  assert_eq(grid[98].p.leak, 0.0)
  assert_eq(grid[11].p.leak, 0.175)
  let repeat = @shaping.scan_points(p, "repeat", format)
  assert_eq(repeat[0].p.seed, 100000000)
  assert_eq(repeat[1].p.seed, 1)
  let omit = @shaping.scan_points(p, "ablation", format)
  assert_eq(omit.length(), 11)
  assert_eq(omit[7].p.omit[1], "trim")
  assert_eq(p.omit.length(), 1)
  assert_false(@shaping.valid_omissions(["sigma", "sigma"]))
  assert_false(@shaping.valid_omissions(["unknown"]))
  assert_eq(@shaping.array_config(p, @sar.default_config()).sigma, 0.0)
}

///|
test "same-grid comparison and reference measurement" {
  assert_eq(@shaping.nearest_bin(10.0, 1024, 16), 11)
  assert_eq(@shaping.alignment_issue(1.0, 1.0, 3, 0, 3, [0, 1, 2]), "")
  assert_true(@shaping.alignment_issue(1.0, 1.0, 3, 0, 3, [0, 1.2, 2]) != "")
  let p = { ..@shaping.defaults(), n: 4096, }
  let trial = @shaping.measure_point(p, @sar.default_config())
  assert_eq(trial.bin, @shaping.loop_bin(p))
  assert_true(trial.sndr.is_finite())
  assert_true(@shaping.baseline(p, "source") is None)
  assert_eq(@shaping.baseline(p, "quiet").unwrap().jitter, 0.0)
}
