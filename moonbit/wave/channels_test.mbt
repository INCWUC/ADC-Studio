///|
fn hint(name : String) -> @wave.ChannelHint {
  {
    name,
    kind: "real",
    n: 500,
    axis: 0,
    min: 0.0,
    max: 1.2,
    fs: 0.0,
    binary: false,
    binary_width: 0,
    packed: 0,
  }
}

///|
test "channel selection prioritises complete bus and conversion-ready signal" {
  let t = { ..hint("time"), kind: "time", axis: -1, fs: 1.0e7, }
  let r = @wave.recommend([
    t,
    hint("CLK"),
    hint("/ADC/EOC"),
    hint("/D_0"),
    hint("/D_2"),
    hint("/D_1"),
    hint("/Voutp"),
    hint("/Voutn"),
  ]).unwrap()
  assert_eq(r.mode, "bits")
  assert_eq(r.clock, 2)
  assert_eq(r.sampling, "edge")
  assert_eq(r.bits, 3)
  assert_eq(r.logic, 0.6)
  assert_eq(r.mapping[0], 4)
  assert_eq(r.mapping[2], 3)
  assert_eq(@wave.channel_ids("bits", r.index, r.minus, false, r.mapping)[0], 3)
  assert_eq(@wave.indexed_bits([true, false, true, false], 0, 2)[1], 3)
}

///|
test "gaps and aliases make an ambiguous bus ineligible" {
  let r = @wave.recommend([
    hint("D[0]"),
    hint("D<0>"),
    hint("D(2)"),
    hint("VoutPos (V)"),
    hint("VoutNeg"),
  ]).unwrap()
  assert_eq(r.mode, "diff")
  assert_eq(r.minus, 4)
  assert_eq(r.buses.length(), 1)
  assert_false(r.buses[0].complete)
  assert_eq(r.buses[0].bits[1], -1)
  assert_eq(r.buses[0].bits[2], -1)
  assert_true(@wave.recommend([]) is None)
  let c = hint("Dout<13:0>")
  let signed = @wave.recommend([{ ..c, min: -125.0, max: 127.0, }]).unwrap()
  assert_eq(signed.mode, "signed")
  assert_eq(signed.bits, 14)
}
