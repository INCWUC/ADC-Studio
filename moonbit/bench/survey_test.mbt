///|
test "classify hybrids while respecting word boundaries" {
  let tags = @bench.classify(
    "TI Pipe + SAR / SDCT", "A noise-shaping SAR quantizer",
  )
  debug_inspect(
    tags,
    content="<FixedArray: [\"NS-SAR\", \"Pipeline\", \"ΣΔ\", \"SAR\", \"TI\"]>",
  )
  debug_inspect(
    @bench.classify("ISSCC", ""),
    content="<FixedArray: [\"其他\"]>",
  )
  debug_inspect(
    @bench.classify("Single slope", ""),
    content="<FixedArray: [\"SS\"]>",
  )
}

///|
test "filter and rank candidates on both axes, break ties by Survey index" {
  let row : @bench.Row = {
    fs: 10,
    bw: 4,
    index: 32,
    tags: ["SAR", "TI"],
    year: 2026,
    venue: "ISSCC",
  }
  let f : @bench.Filter = {
    types: ["SAR", "SS"],
    all: true,
    venue: "all",
    since: 2022,
    fsLow: 1,
    fsHigh: 10,
    bwLow: 4,
    bwHigh: 12,
  }
  assert_false(@bench.matches(row, f))
  assert_true(@bench.matches(row, { ..f, all: false, }))
  assert_false(@bench.matches(row, { ..f, all: false, bwLow: 4.000001, }))
  let rows : FixedArray[@bench.Row] = [
    row,
    { ..row, index: 26, },
    { ..row, bw: 1, },
    { ..row, fs: 11, },
    { ..row, fs: 0, },
  ]
  debug_inspect(@bench.neighbors(rows, 5, 4, 2), content="<FixedArray: [1, 0]>")
  let log_power = @bench.distribution(
    [0.0, -2.0, 4.0, 1.0, @double.not_a_number],
    true,
  )
  assert_eq(log_power.count, 2)
  assert_eq(log_power.median, 2.5)
}

///|
test "bounded comparisons retain the selected record during deletion" {
  let original = @bench.Comparison::new(["A", "B", "C"], 2).unwrap()
  let group = original.edit(0, None).unwrap()
  assert_eq(group.reference, 1)
  assert_eq(group.points[1], "C")
  assert_eq(group.edit(1, None).unwrap().reference, 0)
  assert_true(original.append(["D", "E", "F", "G"], None) is None)
  assert_true(original.select(-1) is None)
  assert_true(original.edit(3, Some("D")) is None)
  assert_eq(original.edit(1, Some("X")).unwrap().points[1], "X")
  assert_eq(original.points[1], "B")
  assert_true(@bench.design_issue("", 1, 1, 0, None) != "")
  assert_true(@bench.design_issue("D", 1, 1, 0, None) != "")
  assert_true(@bench.design_issue("D", 2, 1, 0, Some(0)) != "")
  assert_eq(@bench.design_issue("D", 2, 1, 0, None), "")
}
