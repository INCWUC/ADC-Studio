///|
test "signal export preserves offset codes, complement words and signed input" {
  let p : @report.SampleEncoding = {
    bits: 12,
    mode: "bits",
    twos: true,
    normalizedBy: 0.25,
    offset: 0.7,
  }
  assert_eq(p.original(-1), 2048.0)
  assert_eq(p.original(0), 0.0)
  assert_eq(p.original(1), 2047.0)
  assert_eq({ ..p, mode: "signed", }.original(-1), -2048.0)
  assert_eq({ ..p, bits: 32, }.original(-1), 2147483648.0)
  assert_eq({ ..p, bits: 32, twos: false, }.original(1), 4294967295.0)
  assert_eq({ ..p, bits: 0, mode: "diff", }.original(0.5), 0.825)
}

///|
test "timestamped sample export uses absolute indices and refuses partial time axes" {
  let p : @report.SampleEncoding = {
    bits: 0,
    mode: "",
    twos: false,
    normalizedBy: 1,
    offset: 0,
  }
  let times : FixedArray[Double] = [1.0, 1.25, 1.5, 1.75, 2.0]
  let number = fn(x : Double) { (x * 100.0).to_int().to_string() }
  let table = @report.samples_csv([0.5, -0.5], 1, times, 2.0, p, number)
  assert_eq(table[:].join(""), "time_s,normalized\r\n125,50\r\n150,-50")
  assert_eq(@report.captured_rate(times, 2.0), 4.0)
  assert_eq(@report.captured_rate([], 2.0), 2.0)
  assert_eq(
    @report.samples_csv([0.5, -0.5], 4, times, 2.0, p, number).length(),
    0,
  )
  assert_eq(@report.spectrum_csv([0.0], [], 0.5, number).length(), 0)
  assert_eq(@report.spectrum_csv([0.0], [1.0], 1.0, number)[1], "\r\n0,0,100,0")
}
