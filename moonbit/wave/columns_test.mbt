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
