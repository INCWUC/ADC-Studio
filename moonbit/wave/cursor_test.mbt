///|
test "cursor selection includes endpoints and keeps A as the reference when reversed" {
  let l : @wave.Lane = {
    t: [0.0, 1.5, 2.25, 3.25, 4.0],
    v: [0.0, 1.0, 2.0, 3.0, 4.0],
    scale: 1.0e-6,
    digital: false,
    hold: false,
    threshold: 0.0,
  }
  let selection = l.between(
    { a: 3.25e-6 - 1.0e-15, b: 1.5e-6 + 1.0e-15, },
    1.0e-6,
  )
  assert_eq(selection.start, 1)
  assert_eq(selection.end, 4)
  assert_eq(selection.near, 3)
  assert_eq(l.between({ a: 5.0e-6, b: 6.0e-6, }, 1.0e-6).near, 4)
  let none = l.between({ a: -2.0, b: -1.0, }, 1.0e-6)
  assert_eq(none.start, none.end)
  assert_eq(none.near, 0)
  assert_true(l.initial_window(5, 1.0e6, true) is None)
  assert_true(l.initial_window(4, 1.0e6, false).unwrap().span() > 0.0)
  assert_eq(l.initial_cursors(1, true).unwrap().b, l.time(4))
}

///|
test "zoom clamps to the domain and keeps a nonzero width at large absolute timestamps" {
  let d : @wave.Interval = { a: 2.0, b: 5.0, }
  let z = d.zoom(4.75, 0.5, 0.01)
  assert_eq(z.a, 4.5)
  assert_eq(z.b, 5.0)
  assert_eq(d.zoom(-5.0, 110.0, 0.01).span(), 3.0)
  let large : @wave.Interval = { a: 1.0e9, b: 1.0e9 + 1.0, }
  assert_true(large.zoom(1.0e9, 1.0e-15, 1.0e-9).span() > 0.0)
}

///|
test "scope word formatting preserves unsigned 32-bit codes" {
  assert_eq(@wave.bus_text(4294967295.0, 16, 32).unwrap(), "0xFFFFFFFF")
  assert_eq(@wave.bus_text(11.0, 2, 8).unwrap(), "00001011")
  assert_eq(@wave.bus_text(11.0, 16, 12).unwrap(), "0x00B")
  assert_true(@wave.bus_text(10.1, 16, 12) is None)
  assert_true(@wave.bus_text(0.0 / 0.0, 2, 8) is None)
  let codes = @wave.output_values([-1.0, 0.0, 1.0], 12)
  assert_eq(codes[0], 0.0)
  assert_eq(codes[1], 2048.0)
  assert_eq(codes[2], 4095.0)
}

///|
test "EOC precedes the digital bits without changing their source order" {
  let channels : FixedArray[@wave.LaneMetadata] = [
    { id: 0, kind: "time", name: "t", unit: "s", n: 10, },
    { id: 1, kind: "analog", name: "in", unit: "", n: 10, },
    { id: 2, kind: "logic", name: "D0", unit: "", n: 10, },
    { id: 3, kind: "logic", name: "D1", unit: "", n: 10, },
    { id: 4, kind: "logic", name: "EOC", unit: "", n: 10, },
  ]
  let plan = @wave.lane_plan(channels, [3, 2], "bits", 0, 4, true)
  assert_eq(plan.length(), 4)
  assert_eq(plan[0].id, 4)
  assert_true(plan[0].required)
  assert_eq(plan[1].id, 2)
  assert_eq(plan[2].id, 3)
  assert_false(plan[2].bus)
  assert_eq(plan[3].unit, "V")
  assert_false(plan[3].required)
}
