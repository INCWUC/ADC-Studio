///|
test "print and screen plots preserve sample peaks and labels" {
  let levels : FixedArray[Double] = FixedArray::make(1025, -100.0)
  levels[123] = -1.0
  let t : @figure.Trace = {
    label: "A",
    df: 1,
    fs: 2048,
    osr: 4,
    spectrum: levels,
    tones: [],
    spur: 123,
    correction: 1.5,
    color: "",
  }
  let s = @figure.initial_style(t.fs, t.osr)
  let style = { ..s, width: 150, psd: true, log: true, zoom: true, }
  let scene = @figure.spectrum([t, t], style, false, fn(x) { x.to_string() }).unwrap()
  let svg = scene.svg(false, fn(x) { x.to_string() })
  assert_true(svg.contains("Spur"))
  assert_true(svg.contains("PSD (dBFS/Hz)"))
  assert_true(svg.contains("Zoom (Hz)"))
  assert_eq(levels[123], -1.0)
  assert_true(
    @figure.chart_issue(t.fs, t.df, { ..s, high: s.low + 1.0, }) != "",
  )
  assert_true(@figure.chart_issue(t.fs, t.df, { ..style, left: 1.0, }) != "")
  assert_true(
    @figure.spectrum([], style, true, fn(x) { x.to_string() }) is Err(_),
  )
}
