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

///|
test "filters, stable metric ordering and reference neighbors have separate positions" {
  let a : @bench.Row = {
    index: 200,
    fs: 10,
    bw: 4,
    venue: "ISSCC",
    tags: ["SAR", "TI"],
    year: 2024,
  }
  let rows : FixedArray[@bench.Row] = [
    a,
    { ..a, index: 77, fs: 20, },
    { ..a, index: 99, fs: 110, },
    { ..a, index: 10, year: 2012, },
    { ..a, index: 43, fs: 12, },
  ]
  let filter : @bench.Filter = {
    types: ["TI", "SAR"],
    all: true,
    venue: "ISSCC",
    since: 2022,
    fsLow: 10,
    fsHigh: 110,
    bwLow: 4,
    bwHigh: 4,
  }
  let d : @bench.DesignPoint = {
    name: "A",
    source: "manual",
    review: 0,
    fs: 10,
    bw: 4,
    sndr: 80,
    fin: 0,
    power: 0,
    known: false,
  }
  let values = [0.1, 0.1, 0.01, 0.01, @double.not_a_number]
  let metric = fn(i : Int32, _ : String) { values[i] }
  let b = @bench.research_order(
    rows,
    filter,
    "power",
    metric,
    Some(d),
    2,
    false,
  )
  debug_inspect(b.positions, content="<FixedArray: [2, 0, 1, 4]>")
  debug_inspect(b.peers, content="<FixedArray: [0, 4, 1]>")
  let subset = @bench.research_order(
    rows,
    filter,
    "fs",
    metric,
    Some(d),
    2,
    true,
  )
  debug_inspect(subset.positions, content="<FixedArray: [1, 4, 0]>")
  let all = @bench.research_order(
    rows,
    filter,
    "nearest",
    metric,
    Some(d),
    2,
    false,
  )
  debug_inspect(all.positions, content="<FixedArray: [0, 4, 1, 2]>")
  let empty = @bench.research_order(
    rows,
    { ..filter, venue: "VLSI", },
    "year",
    metric,
    None,
    2,
    false,
  )
  assert_eq(empty.positions.length(), 0)
}
