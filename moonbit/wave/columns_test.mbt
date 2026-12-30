///|
fn level_column() -> @wave.Column {
  {
    name: "DOUT",
    kind: "real",
    unit: "V",
    clock: 0,
    scale: 1.0,
    v: [10.0, 15.0, 99.0, 0.0],
    binary: [],
    binary_width: 0,
    hex: [],
    packed: 0,
  }
}

///|
test "packed and alternate representations never affect an auxiliary channel" {
  let c = level_column()
  let hex = c.samples("hex", false).unwrap()
  assert_eq(hex[0], 16.0)
  assert_eq(hex[1], 21.0)
  assert_eq(hex[2], 153.0)
  assert_eq(c.samples("hex", true).unwrap()[0], 10.0)
  assert_eq({ ..c, kind: "bus", }.samples("hex", false).unwrap()[1], 15.0)
  assert_true(c.samples("binary", false) is Err(_))
  let selected = { ..c, binary: [2.0, 1.0, 3.0, 0.0], }
  assert_eq(selected.samples("binary", false).unwrap()[0], 2.0)
  assert_eq(c.v[0], 10.0)
  let bad = { ..c, v: [-1.0, 0.5, 0.0 / 0.0], }
  for code in bad.samples("hex", false).unwrap() {
    assert_true(code.is_nan())
  }
}

///|
test "independent axes validate every segment, including tied time stamps" {
  let c = level_column()
  let time = {
    ..c,
    name: "time",
    kind: "time",
    scale: 1.0e-9,
    v: [1.0, 2.0, 2.0, 4.0],
  }
  let v = c.trace(Some(time), "volt", 0.0, true, false, 0, 99).unwrap()
  assert_eq(v.scale, 1.0e-9)
  assert_false(v.hold)
  let word = c
    .trace(Some(time), "unsigned", 1.0e-6, true, false, 0, 99)
    .unwrap()
  assert_eq(word.scale, 1.0e-6)
  assert_true(word.hold)
  let reversed = { ..time, v: [1.0, 2.0, 0.0, 4.0], }
  assert_true(c.trace(Some(reversed), "volt", 0, true, false, 0, 99) is Err(_))
  let mismatch = { ..time, v: [1.0, 2.0], }
  assert_true(c.trace(Some(mismatch), "diff", 0, true, false, 0, 99) is Err(_))
  let at_rows = c.trace(None, "volt", 0, false, false, 0, 99).unwrap()
  assert_true(at_rows.hold)
  assert_eq(at_rows.t.length(), 0)
}

///|
test "clocked top plates use independent axes, held edges and optional decisions" {
  let zero = level_column()
  let axis = {
    ..zero,
    kind: "time",
    v: [0.0, 1.0, 2.0, 3.0],
    clock: -1,
    scale: 0.5,
  }
  let clk = { ..zero, kind: "logic", v: [0.0, 1.0, 0.0, 1.0], }
  let other = { ..axis, v: [0.0, 1.0, 1.0, 2.0], scale: 1.0, }
  let vp = { ..zero, v: [0.0, 2.0, 4.0, 6.0], }
  let vn = { ..zero, v: [0.0, 1.0, 3.0, 5.0], clock: 2, }
  let decision = { ..clk, v: [0, 0, 1, 1], }
  let cols : FixedArray[@wave.Column] = [axis, clk, other, vp, vn, decision]
  let ids : @wave.Plates = { clk: 1, vp: 3, vn: 4, bit: 5, }
  let rows = @wave.align_columns(cols, ids, 2, 0, false, 0.5, 0.0).unwrap()
  assert_eq(rows[0].time, 0.5)
  assert_eq(rows[0].vp, 2.0)
  assert_eq(rows[0].vn, 0.5)
  assert_eq(rows[0].decision, 0)
  assert_eq(rows[1].time, 1.5)
  assert_eq(rows[1].vn, 4.0)
  assert_eq(rows[1].decision, 1)
  let optional = @wave.align_columns(
    cols,
    { ..ids, bit: -1, },
    1,
    0,
    true,
    0.5,
    0.0,
  ).unwrap()
  assert_eq(optional[0].time, 1.0)
  assert_eq(optional[0].vn, 3.0)
  assert_eq(optional[0].decision, -1)
  assert_true(
    @wave.align_columns(cols, { ..ids, bit: 1, }, 2, 0, false, 0.5, 0.0)
    is Err(_),
  )
  assert_true(@wave.align_columns(cols, ids, 2, -1, false, 0.5, 0.0) is Err(_))
  let malformed : Array[FixedArray[Double]] = [
    [0.0, 1.0, 0.0, 2.0],
    [0.0, 1.0],
    [0.0, 1.0, 0.0 / 0.0, 2.0],
  ]
  for bad in malformed {
    let invalid = cols.copy()
    invalid[2] = { ..other, v: bad, }
    assert_true(
      @wave.align_columns(invalid, ids, 2, 0, false, 0.5, 0.0) is Err(_),
    )
  }
}
