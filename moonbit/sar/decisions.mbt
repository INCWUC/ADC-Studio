///|
/// Reset per-capacitor adjustments and calibration whenever the DAC
/// changes its number of bit decisions. Keep unrelated operating settings.
pub fn Config::with_weights(
  self : Config,
  bits : Int32,
  weights : FixedArray[Double],
) -> Config {
  let n = weights.length()
  {
    ..self,
    bits,
    weights,
    trim: FixedArray::make(n, 0.0),
    pattern: FixedArray::makei(n, fn(i) {
      if i % 2 == 0 {
        "mcs"
      } else {
        "mono"
      }
    }),
    correction: { bias: 0.0, weights: weights.copy(), },
  }
}
