///|
test "drawings escape labels and separate screen from print colours" {
  let page = @figure.Scene::new(220, 135)
  page.path([[1, 2], [3, 4]], color="#174fa5")
  page.text(10, 20, "<a & b> (test)", 8)
  let fmt = fn(x : Double) { x.to_int().to_string() }
  let print = page.svg(false, fmt)
  assert_true(print.contains("&lt;a &amp; b&gt;"))
  assert_true(print.contains("#174fa5"))
  assert_false(print.contains("var(--"))
  assert_true(page.svg(true, fmt).contains("var(--trace-blue)"))
  let pdf = page.pdf(fmt)
  assert_true(pdf.contains("\\(test\\)"))
  assert_true(pdf.has_suffix("%%EOF\n"))
  assert_false(@figure.valid_ink("#FF123G"))
}
