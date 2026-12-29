///|
test "strict engineering input" {
  for s in ["", "   ", "1e", "1.2.3", "1_000", "Infinity", "0x10", "-1", "12 k"] {
    assert_true(@bench.numeric(s, false).is_nan())
  }
  assert_eq(@bench.numeric("-125.5", true), -125.5)
  assert_eq(@bench.numeric("  .25E+3 ", false), 250.0)
  assert_eq(@bench.numeric("1.", false), 1.0)
}

///|
test "measured power retains provenance and frequency while manual changes detach" {
  let d : @bench.DesignPoint = {
    name: "ADC",
    source: "fft",
    review: 1,
    fs: 1.0e7,
    bw: 1.0e6,
    sndr: 74.0,
    power: 0,
    known: false,
    fin: 125000,
  }
  let powered = d.apply_milliwatts("1")
  assert_eq(powered.source, "fft")
  assert_true((powered.reading("walden") - 122.0703125).abs() < 1.0e-10)
  assert_eq(powered.reading("schreier"), 164.0)
  assert_eq(powered.issue(), "")
  assert_true(powered.apply_milliwatts("").reading("power").is_nan())
  let lower = powered.edit("bw", "51", 1, fn(v) { v })
  assert_eq(lower.source, "manual")
  assert_eq(lower.bw, 51000.0)
  assert_true(lower.fin.is_nan())
  assert_eq(lower.sndr, powered.sndr)
  assert_true(powered.apply_milliwatts("0").issue() != "")
}
