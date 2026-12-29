///|
test "DC zoom and ordered code axis" {
  let o : @linearity.Options = {
    mode: "dc",
    fit: "best",
    bits: 8,
    span: 2,
    known: false,
    peak: 1,
    center: 0,
    dnlLimit: 1,
    inlLimit: 1,
    offsetLimit: 2,
    gainLimit: 2,
  }
  let counts : FixedArray[Double] = FixedArray::make(256, 0.0)
  counts[72] = 300
  counts[73] = 500
  let r = @linearity.measure(counts, o, true).unwrap()
  let fmt = fn(x : Double) { x.to_string() }
  let plot = @figure.density_plot([r], "count", true, true, true, fmt).unwrap()
  assert_eq(plot.x0, 70)
  assert_eq(plot.x1, 75)
  assert_true((plot.x)(72) < (plot.x)(73))
  assert_true(plot.drawing.svg(false, fmt).contains("Output code"))
  let table = @report.density_table(r, o, "x", fn(c) { c })
  assert_eq(table.length(), 257)
  assert_true(table[73][1] is Numeric(300.0))
  assert_true(table[73][8] is Empty)
  assert_true(table[1][23] is Text("DC"))
}
