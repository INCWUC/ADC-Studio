///|
test "suggested differential channels and manual inversion do not mutate input" {
  let csv = StringBuilder()
  csv.write_string("time_ns,VOUTP,VOUTN")
  for i in 0..<128 {
    csv.write_string("\n" + (i * 10).to_string() + ",0.75,0.25")
  }
  let raw = @wave.parse(csv.to_string(), "auto")
  let setup = raw.suggest(1.0e8).unwrap()
  assert_eq(setup.plan.mode, "diff")
  let direct = setup.prepare(raw.cols).sample()
  let reverse = { ..setup, ids: [setup.ids[1], setup.ids[0]], }
  let inverted = reverse.prepare(raw.cols).sample()
  assert_eq(direct.values.samples[0], 0.5)
  assert_eq(inverted.values.samples[0], -0.5)
  assert_eq(raw.cols[1].v[0], 0.75)
  assert_true(raw.suggest(0.0) is None)
}

///|
test "channel selection rejects missing or repeated bit lanes and malformed axes before sampling" {
  let raw = @wave.parse("time_ns,DOUT<1:0>\n0,0\n1,1\n2,2\n3,3", "auto")
  let selected = raw.suggest(1.0e9).unwrap()
  fn invalid(s : @wave.Selection) -> Bool {
    try {
      ignore(s.prepare(raw.cols))
      false
    } catch {
      _ => true
    }
  }
  assert_true(invalid({ ..selected, ids: [999], }))
  assert_true(invalid({ ..selected, time: selected.ids[0], }))
  assert_true(invalid({ ..selected, time: 20, }))
  assert_true(invalid({ ..selected, ids: [], }))
  assert_true(
    invalid({
      ..selected,
      ids: [1, 1],
      plan: { ..selected.plan, bits: 2, mode: "bits", },
    }),
  )
}
