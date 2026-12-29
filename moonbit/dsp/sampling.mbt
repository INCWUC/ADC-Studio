///|
/// The v0.8.0 demo format regenerates its data from a seeded xorshift.
/// The generator is for simulations, not a source of physical randomness.
pub fn normal(seed : Int32) -> () -> Double {
  let mut x = seed.reinterpret_as_uint()
  fn uniform() -> Double {
    x = x ^ (x << 13)
    x = x ^ (x >> 17)
    x = x ^ (x << 5)
    (x.to_double() + 0.5) / 4294967296.0
  }
  fn() {
    let r = (-2.0 * @math.ln(uniform())).sqrt()
    r * @math.cos(2.0 * @math.PI * uniform())
  }
}

///|
/// Deterministic full-scale sine, harmonics, white and shaped noise.
/// The bin and scale constants are part of the on-disk demo1 identity.
pub fn demo_samples(mode : Int32) -> FixedArray[Double] {
  let samples = zeroes(262144)
  let rng = normal(71 + mode)
  let bin = match mode {
    1 => 603.0
    2 => 10513.0
    _ => 5711.0
  }
  let mut prev = 0.0
  let mut older = 0.0
  let f = amplitude(-1.05)
  let h2 = amplitude(-84.2)
  let h3 = amplitude(-79.35)
  let h4 = amplitude(-93.4)
  let h5 = amplitude(-88.3)
  for i in 0..<samples.length() {
    let x = 2.0 * @math.PI * bin * i.to_double() / 65536.0
    let r = rng()
    let y = f * @math.sin(x) +
      h2 * @math.sin(2.0 * x + 0.4) +
      h3 * @math.cos(x * 3.0) +
      h4 * @math.cos(x * 4.0) +
      h5 * @math.sin(5.0 * x)
    let noise = match mode {
      1 => 0.0011 * (r - 2.0 * prev + older) + r * 1.8e-5
      2 => 0.00054 * r + 0.00033 * @math.sin(2.0 * x)
      _ =>
        0.000039 * r +
        0.000026 * (r - prev) +
        0.000012 * (r - 2.0 * prev + older)
    }
    samples[i] = y + noise
    older = prev
    prev = r
  }
  samples
}
