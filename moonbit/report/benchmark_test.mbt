///|
test "design comparison keeps missing power empty and distinguishes ratios from dB differences" {
  let d : @bench.DesignPoint = {
    name: "sample",
    fs: 1.0e7,
    bw: 1.0e6,
    sndr: 70.0,
    fin: 312500.0,
    source: "manual",
    power: 0.001,
    known: true,
    review: -1,
  }
  let t = @report.design_rows(
    [d, { ..d, power: 0.002, sndr: 72.0, }, { ..d, known: false, }],
    0,
  )
  assert_eq(t.length(), 4)
  assert_eq(t[1].length(), 17)
  assert_true(t[2][13] is Numeric(2.0))
  assert_true(t[2][14] is Numeric(2.0))
  assert_true(t[3][14] is Empty)
  assert_true(t[3][15] is Empty)
  assert_true(t[3][16] is Empty)
  assert_eq(@report.design_rows([d], 1).length(), 0)
  let p : @report.SurveyPeer = {
    title: "Test",
    venue: "VLSI",
    year: 2024,
    id: "X",
    arch: "SAR",
    doi: "",
    fs: 1.0e7,
    bw: 0.5e6,
    sndr: 69.5,
    power: 0.0005,
    walden: 0.0,
    schreier: 160,
  }
  let report = @report.benchmark_rows(d, [p], 2)
  assert_eq(report[0].length(), 20)
  assert_true(report[2][15] is Numeric(2.0))
  assert_true(report[2][16] is Numeric(0.5))
  assert_true(report[2][17] is Numeric(2.0))
  assert_true(report[2][18] is Empty)
}
