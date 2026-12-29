///|
test "CSV interprets numeric readings independently of untrusted titles" {
  let cells : FixedArray[FixedArray[@report.Cell]] = [
    [
      Text(" =evil()"),
      Text("ADC \"A\""),
      Numeric(-1.0),
      Empty,
      Numeric(@double.not_a_number),
    ],
  ]
  let csv = @report.csv(cells, fn(v) { v }, fn(v) { v.to_int().to_string() })
  assert_eq(csv, "\uFEFF\"' =evil()\",\"ADC \"\"A\"\"\",\"-1\",\"\",\"\"")
  let sheet = @report.worksheet(cells, fn(v) { v }, fn(v) {
    v.to_int().to_string()
  })
  assert_true(sheet.contains("t=\"inlineStr\""))
  assert_true(sheet.contains("<v>-1</v>"))
  assert_false(sheet.contains("<f>"))
  assert_true(sheet.contains("A1:E1"))
}

///|
test "bounded numeric export and A1 columns" {
  assert_eq(@report.column(27), "AA")
  assert_eq(@report.column(703), "AAA")
  let parts = @report.numeric_csv("Time", 4097, fn(n) { n.to_string() })
  assert_eq(parts.length(), 3)
  assert_eq(parts[2], "\r\n4096")
  assert_eq(@report.xml_escape("A & B <1>\u0003"), "A &amp; B &lt;1&gt;")
}
