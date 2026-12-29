///|
test "manual tone rescaling and automatic bin mode" {
  let base = @shaping.defaults()
  assert_eq(base.rescale(4096, 32).bin, 0)
  let manual = { ..base, bin: 255, }
  let next = manual.rescale(8192, 16)
  assert_eq(next.bin, 127)
  assert_eq(manual.rescale(4096, 128).bin, 15)
  assert_eq(manual.rescale(32, 0).n, base.n)
  assert_true(next.valid())
}

///|
test "independent masking and reset when switching quantizers" {
  let base = @shaping.defaults()
  let masked = base
    .use_shared(true)
    .mask_error("tau", true)
    .mask_error("tau", true)
    .mask_error("unknown", true)
  assert_eq(masked.omit.length(), 1)
  assert_eq(masked.mask_error("tau", false).omit.length(), 0)
  let calibrated = {
    ..masked,
    output: "calibrated",
    quantized: true,
    thermal: true,
  }
  let binary = calibrated.use_shared(false)
  assert_eq(binary.omit.length(), 0)
  assert_false(binary.quantized)
  assert_eq(binary.output, "nominal")
  assert_true(binary.valid())
  assert_false(binary.quiet().thermal)
  assert_true(calibrated.thermal)
  assert_true(calibrated.can_scan_gain())
  assert_false({ ..base, architecture: "Custom", }.can_scan_gain())
}

///|
test "row ranking excludes failed, clipped and nonfinite trials and keeps the first tie" {
  let v : @shaping.TrialResult = {
    sndr: 30,
    bin: 5,
    fin: 1,
    enob: 4,
    sfdr: 31,
    peak: 1,
    clips: 0,
    limited: 0,
    rail: 0,
    error: "",
  }
  let clipped = { ..v, error: "越界或限幅", sndr: 99.0, clips: 5, }
  let missing = @shaping.scan_statistics([None, Some(clipped)])
  assert_eq(missing.best, -1)
  assert_true(missing.mean.is_nan())
  assert_true(@shaping.scan_statistics([Some(v)]).deviation.is_nan())
  let invalid = { ..v, sndr: 0.0 / 0.0, }
  let stats = @shaping.scan_statistics([
    None,
    Some(v),
    Some(clipped),
    Some({ ..v, sndr: 60.0, }),
    Some(invalid),
    Some({ ..v, sndr: 60.0, }),
  ])
  assert_eq(stats.best, 3)
  assert_eq(stats.low, 30.0)
  assert_eq(stats.high, 60.0)
  assert_eq(stats.count, 3)
  assert_eq(stats.mean, 50.0)
  assert_true((stats.deviation - 300.0.sqrt()).abs() < 1.0e-12)
}

///|
test "matching a captured series respects available rows, band edge and array ownership" {
  let p = @shaping.defaults()
  let plan = p.align_to(16.0e6, 65536, 10119, "BH7", 32, 250000.0).unwrap()
  assert_eq(plan.n, 8192)
  assert_eq(plan.osr, 16)
  assert_eq(plan.bin, 129)
  assert_eq(plan.win, "BH7")
  assert_true(plan.valid())
  assert_true(p.align_to(16.0e6, 4096, 4095, "Hann", 16, 1000.0) is None)
  assert_true(p.align_to(16.0e6, 8192, 8192, "Hann", 16, 4.0e6) is None)
  assert_true(
    p.use_shared(true).align_to(16.0e6, 8192, 8192, "Hann", 16, 1.0e3) is None,
  )
}

///|
test "custom NTF handoff preserves stimulus and coherent bin with invalid settings rejected" {
  let design = @shaping.preset(3).unwrap()
  let p = design.experiment(10, 32, -6.5).unwrap()
  assert_eq(p.bin, 103)
  assert_eq(p.win, "Rectangular")
  assert_eq(p.design.zeros.length(), 3)
  assert_eq(p.level, -6.5)
  assert_eq(p.noise, 0.0)
  assert_true(design.experiment(15, 32, -6.5) is None)
  assert_true(design.experiment(10, 0, -6.5) is None)
}
