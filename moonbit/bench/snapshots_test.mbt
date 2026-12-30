///|
test "PVT map snapshots retain the executed grid and sanitize filenames" {
  let nan = @double.not_a_number
  let metrics : @bench.Metrics = {
    sndr: 70,
    sfdr: 80,
    enob: 11.3,
    snr: 71,
    thd: -80,
    fin: 100000,
    fs: 15999998,
    level: -1,
    signal: "private",
    acquisition: "EOC",
    notes: "",
    clip: 0,
    unstable: false,
  }
  let row : @bench.Condition = {
    name: "local/path/device.csv",
    process: "private",
    vdd: nan,
    temp: nan,
    index: 2,
    run: "run-7",
    problem: "",
    result: Some(metrics),
  }
  let decimal = fn(x : Double) { x.to_string() }
  let p = row.design_point(16000000, 8, false, decimal).unwrap()
  assert_eq(p.fs, 16000000.0)
  assert_eq(p.bw, 1000000.0)
  assert_eq(p.name, "工况 3")
  assert_eq(p.review, 0)
  assert_false(p.known)
  assert_true(p.power.is_nan())
  let clipped = {
    ..row,
    process: "TT",
    run: "007",
    result: Some({ ..metrics, clip: 1, }),
  }
  let checked = clipped.design_point(16000000, 8, true, decimal).unwrap()
  assert_eq(checked.review, 1)
  assert_eq(checked.name, "TT MC007")
  assert_eq(checked.source, "pvtDemo")
  assert_true(
    { ..row, problem: "failed", }.design_point(16000000, 8, false, decimal)
    is None,
  )
  assert_true(
    { ..row, result: None, }.design_point(16000000, 8, false, decimal) is None,
  )
  assert_true(
    { ..row, result: Some({ ..metrics, sndr: nan, }), }.design_point(
      16000000, 8, false, decimal,
    )
    is None,
  )
}

///|
test "project design reference reassembles every slot, including the last" {
  for n in 1..<=6 {
    let points = FixedArray::makei(n, fn(i) { i + 10 })
    for i in 0..<n {
      let stored = @bench.Comparison::new(points, i)
        .unwrap()
        .selection()
        .unwrap()
      assert_eq(stored.others.length(), n - 1)
      assert_eq(stored.design, i + 10)
      let restored = stored.comparison().unwrap()
      assert_eq(restored.reference, i)
      for j in 0..<n {
        assert_eq(restored.points[j], points[j])
      }
    }
  }
  let bad : @bench.Selection[Int32] = { design: 5, index: 2, others: [1], }
  assert_true(bad.comparison() is None)
  assert_true(
    { ..bad, index: 0, others: [1, 2, 3, 4, 5, 6], }.comparison() is None,
  )
}
