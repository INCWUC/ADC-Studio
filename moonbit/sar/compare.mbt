///|
/// A controlled three-way comparison at a single coherent input. The
/// ideal timing trial removes finite settling and offset. The binary
/// baseline replaces the custom weights but keeps process and timing.
pub fn comparison_sndr(a : Network) -> FixedArray[Double]? {
  let c = a.c
  let settled = { ..c, tau: 0.0, offset: 0.0, }
  let binary = c.with_weights(c.bits, weights(c.bits, 0))
  guard build(settled, c.seed) is Some(b) && build(binary, c.seed) is Some(d) else {
    return None
  }
  let values = FixedArray::make(3, @double.not_a_number)
  let designs = [a, b, d]
  let p : @dsp.SpectrumConfig = {
    n: 8192,
    fs: c.fs * 1.0e6,
    window: "Rectangular",
    osr: 1.0,
    orders: 5,
    search: Full,
    guard_bins: 0,
    radius: 0,
    frames: 1,
  }
  for i in 0..<3 {
    guard sine_record(designs[i], 8192) is Some(record) else { return None }
    guard @dsp.analyze(record.samples, p) is Some(spectrum) else { return None }
    values[i] = spectrum.sndr
  }
  Some(values)
}
