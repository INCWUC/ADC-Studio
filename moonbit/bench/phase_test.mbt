///|
fn fixture() -> @bench.DelayInput raise @wave.ParseError {
  let c = @wave.parse(@bench.delay_csv(), "auto").cols
  let wave = c[2]
    .trace(Some(c[0]), "unsigned", 0.0, true, false, 0, 4095)
    .unwrap()
  let clock = c[1].trace(Some(c[0]), "unsigned", 0.0, true, true, 0, 1).unwrap()
  {
    signals: [wave],
    clock: Some(clock),
    origin: 10.0e-9,
    min_period: 1.0e-7,
    start: 0,
    first: None,
    last: None,
    settings: {
      sampling: "edge",
      mode: "unsigned",
      bits: 12,
      fs: 1.0e7,
      skip: 0,
      stride: 1,
      phaseSec: 0,
      threshold: 0.5,
      falling: false,
      logic: 0.5,
      twos: false,
      offset: 0,
      normalizedBy: 1,
    },
    spectrum: {
      n: 1024,
      fs: 1.0e7,
      osr: 1,
      window: "Hann",
      orders: 5,
      search: Full,
      guard_bins: 0,
      radius: 2,
      frames: 1,
    },
  }
}

///|
test "end-to-end synthetic EOC scan resolves a 50 ns center on a stable 31-point interval" {
  let p = fixture()
  let scan : @bench.Scan = {
    start: 0,
    end: 90.0e-9,
    step: 2.5e-9,
    tolerance: 0.5,
  }
  let mut completed = 0
  let result = p
    .run(scan, fn(k) { completed = k }, fn(_) { "invalid capture" }, fn(_, _) {
      ""
    })
    .unwrap()
  assert_eq(completed, 37)
  let band = result.window.unwrap()
  assert_eq(band.lo, 5)
  assert_eq(band.hi, 35)
  assert_eq(band.pick, 20)
  assert_true((result.rows[20].sndr - 73.833386).abs() < 1.0e-6)
  assert_true(result.rows[36].reason != "")
}

///|
test "invalid trigger period, row sampling and out-of-range FFT offsets cannot yield a recommendation" {
  let p = fixture()
  let scan : @bench.Scan = {
    start: 0,
    end: 60.0e-9,
    step: 20.0e-9,
    tolerance: 0.5,
  }
  fn run(p : @bench.DelayInput) -> Result[@bench.DelayResult, String] {
    p.run(scan, fn(_) { () }, fn(_) { "invalid capture" }, fn(_, _) { "" })
  }
  assert_true(run({ ..p, min_period: 60.0e-9, }) is Err(_))
  assert_true(
    run({ ..p, settings: { ..p.settings, sampling: "rows", }, }) is Err(_),
  )
  let short = run({ ..p, start: 512, }).unwrap()
  assert_true(short.window is None)
  assert_true(short.rows.iter().all(fn(r) { r.reason != "" }))
}

///|
test "matching the FFT grid tolerates small timestamp rounding only" {
  assert_true(@bench.compatible_rate(10000009.99, 1.0e7))
  assert_false(@bench.compatible_rate(10000010.01, 1.0e7))
  assert_false(@bench.compatible_rate(-1, -1))
  assert_false(@bench.compatible_rate(1.0e7, 0))
  assert_false(@bench.compatible_rate(0.0 / 0.0, 1.0e7))
}
