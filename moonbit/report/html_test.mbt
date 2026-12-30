///|
test "standalone report escapes file names and repeats escaped headings in mobile labels" {
  let s = @report.html_table("readings", ["a\"b"], [["<img src=x> & text"]]).unwrap()
  assert_true(s.contains("<th scope=\"col\">a&quot;b</th>"))
  assert_true(s.contains("data-field=\"a&quot;b\""))
  assert_true(s.contains("&lt;img src=x&gt; &amp; text"))
  assert_false(s.contains("<img"))
  assert_true(@report.html_table("x", ["B", "A"], [["1"]]) is None)
}

///|
test "report trace ignores DC and includes narrow peaks and the final bin" {
  let spectrum : FixedArray[Double] = [
    0.0, -200.0, -201.0, -45.0, -44.0, -170.0, -100.0, -12.0,
  ]
  let peaks = @report.peak_hold(spectrum, 3, -160)
  assert_eq(peaks.length(), 3)
  assert_eq(peaks[0], -160.0)
  assert_eq(peaks[1], -44.0)
  assert_eq(peaks[2], -12.0)
  assert_eq(@report.peak_hold(spectrum, 3000, -160).length(), 7)
  assert_eq(@report.peak_hold([], 3000, -160).length(), 0)
  assert_eq(@report.peak_hold(spectrum, 0, -160).length(), 0)
}
