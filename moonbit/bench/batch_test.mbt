///|
test "select a stable interval, discard a lucky singleton and a narrow pulse" {
  let o : @bench.Scan = { start: 0.0, end: 7.0, step: 1.0, tolerance: 0.3, }
  let levels : FixedArray[Double] = [
    70.0, 70.1, 70.0, 99.0, 69.0, 69.0, 69.0, 69.0,
  ]
  let rows = @bench.sweep(
    o,
    true,
    fn(i, _) {
      {
        samples: [0.5],
        sndr: levels[i],
        enob: 11.0,
        sfdr: 80.0,
        peak: 12,
        transitions: 0,
        near: 0,
        clip: 0,
        deltaPct: 0.0,
        warning: "",
        reason: "",
      }
    },
    fn(_) { () },
  )
  let window = @bench.plateau(rows, o.tolerance, true).unwrap()
  assert_eq(window.lo, 0)
  assert_eq(window.hi, 2)
  assert_eq(window.pick, 1)
  rows[1] = { ..rows[1], transitions: 2, }
  assert_eq(@bench.plateau(rows, o.tolerance, true).unwrap().pick, 5)
  assert_eq(@bench.delay_count({ ..o, step: 0.0, }), 0)
}

///|
test "failed PVT records, sample sigma, first minimum and clipping" {
  let stats = @bench.statistics([5.0, 0.0 / 0.0, 3.0, 3.0])
  assert_eq(stats.count, 3)
  assert_eq(stats.index, 2)
  assert_true((stats.sigma - (4.0 / 3.0).sqrt()).abs() < 1.0e-12)
  assert_true(@bench.statistics([8.0]).sigma.is_nan())
  let metrics : @bench.Limits = { sndr: 70.0, sfdr: 75.0, enob: 11.0, }
  assert_eq(@bench.grade(metrics, 0, false, metrics), "达标")
  assert_eq(@bench.grade(metrics, 1, false, metrics), "需复核")
  assert_eq(
    @bench.grade(metrics, 0, false, { ..metrics, sndr: 70.1, }),
    "未达标",
  )
}
