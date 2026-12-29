///|
test "power units and decisions per conversion" {
  let plan : @design.PowerPlan = {
    fs: 10,
    supply: 1.2,
    bits: 10,
    staticUA: 7,
    osr: 1,
    sndr: 58,
  }
  let b = @design.power(plan, [1.3, 0.12, 0.17, 0.8]).unwrap()
  assert_true((b.total - 58.4).abs() < 1.0e-12)
  assert_eq(b.microwatts[1], 12.0)
  assert_true((b.per_sample - 5.84).abs() < 1.0e-12)
  assert_true(@design.power(plan, [0, 1]) is None)
  assert_true(@design.power({ ..plan, fs: 0, }, [1, 1, 1, 1]) is None)
}

///|
test "squared voltage allocations reconstruct the input noise power" {
  let b = @design.budget(14, 1, 100000, 16, 27, 75000)
  let a = @design.allocate(b, 16, [30, 20, 25, 15, 10]).unwrap()
  let mut sum = 0.0
  for v in a.amplitude {
    sum += v * v
  }
  assert_true((sum / (b.e * b.e) - 1.0).abs() < 1.0e-12)
  assert_true(
    (a.capacitor_pf * 1.0e-12 * 16.0 * sum * 0.3 / b.kT - 1.0).abs() < 1.0e-12,
  )
  assert_true(@design.allocate(b, 16, [0, 5]) is None)
  assert_true(@design.allocate(b, 16, [1, -2]) is None)
}
