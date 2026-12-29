///|
pub(all) struct FirPlan {
  factor : Int32
  taps : Int32
  pass : Double
  cyclic : Bool
}

///|
/// Validate a concrete plan. Factor 0 belongs to the UI's auto-selection
/// policy, not to a convolution with an explicit input sampling rate.
pub fn FirPlan::valid(self : FirPlan) -> Bool {
  self.factor is (2 | 4 | 8 | 16 | 32 | 64 | 128) &&
  self.taps is (31 | 63 | 127 | 255) &&
  (
    self.pass == 0.5 ||
    self.pass == 0.6 ||
    self.pass == 0.7 ||
    self.pass == 0.8 ||
    self.pass == 0.9
  )
}

///|
pub fn factor_for(osr : Double) -> Int32 {
  let mut factor = 2
  while factor < 128 && (factor * 2).to_double() <= osr {
    factor = factor * 2
  }
  factor
}

///|
fn bessel_i0(x : Double) -> Double {
  let mut s = 1.0
  let mut y = 1.0
  for i in 1..<50 {
    y = y * (x * x / (4 * i * i).to_double())
    s = s + y
    if y < 1.0e-16 * s {
      break
    }
  }
  s
}

///|
/// Odd-length Kaiser half-band coefficients. Centre exactly 1/2, DC
/// gain unity, and every other tap exactly zero except for the centre.
pub fn halfband(n : Int32) -> FixedArray[Double]? {
  let beta = match n {
    31 => 5.0
    63 => 8.5
    127 => 12.0
    255 => 15.0
    _ => return None
  }
  let h = (n - 1) / 2
  let b = zeroes(n)
  let mut sum = 0.0
  for i = 1; i <= h; i = i + 2 {
    let x = i.to_double() / h.to_double()
    let tap = (if i % 4 == 1 { 1.0 } else { -1.0 }) *
      bessel_i0(beta * (1.0 - x * x).sqrt()) /
      i.to_double()
    b[h - i] = tap
    b[h + i] = tap
    sum = sum + tap
  }
  for i = 1; i <= h; i = i + 2 {
    let t = b[h + i] / (4.0 * sum)
    b[h + i] = t
    b[h - i] = t
  }
  b[h] = 0.5
  Some(b)
}

///|
pub(all) struct FirResponse {
  b : FixedArray[Double]
  ripple : Double
  rejection : Double
  pass : Double
  stop : Double
  curve : FixedArray[Double]
  delay : Int32
}

///|
/// Frequencies are fractions of the input sample rate, delay is in
/// input samples. A cosine recurrence evaluates the zero-phase response.
pub fn fir_response(p : FirPlan) -> FirResponse? {
  if !p.valid() {
    return None
  }
  guard halfband(p.taps) is Some(b) else { return None }
  let h = (p.taps - 1) / 2
  let d = p.factor
  fn response(f : Double) -> Double {
    let mut v = 1.0
    for stage = 1; stage < d; stage = stage * 2 {
      let z = @math.cos(2.0 * @math.PI * f * stage.to_double())
      let m = 4.0 * z * z - 2.0
      let mut last = z
      let mut cur = z
      let mut out = 0.5
      for k = 1; k <= h; k = k + 2 {
        out = out + 2.0 * b[h + k] * cur
        let next = m * cur - last
        last = cur
        cur = next
      }
      v = v * out
    }
    power_db(v * v)
  }
  let pass = p.pass / (2 * d).to_double()
  let stop = (2.0 - p.pass) / (2 * d).to_double()
  let mut ripple = 0.0
  let mut rejection = @double.neg_infinity
  let curve = zeroes(2049)
  for j in 0..<2049 {
    ripple = Double::max(ripple, response(pass * j.to_double() / 2048.0).abs())
    curve[j] = Double::max(
      -180.0,
      response(j.to_double() / (2048 * d).to_double()),
    )
  }
  let steps = Int32::max(8192, d * 256)
  for j in 0..<(steps + 1) {
    rejection = Double::max(
      rejection,
      response(stop + (0.5 - stop) * j.to_double() / steps.to_double()),
    )
  }
  Some({ b, ripple, rejection, pass, stop, curve, delay: h * (d - 1), })
}

///|
pub(all) struct Decimation {
  samples : FixedArray[Double]
  counts : FixedArray[Int32]
  delay : Int32
  first : Int32
}

///|
pub fn minimum_input(p : FirPlan) -> Int32 {
  if !p.valid() {
    return 0
  }
  64 * p.factor + (if p.cyclic { 0 } else { (p.taps - 2) * (p.factor - 1) })
}

///|
/// Cascaded 2x stages. Evaluate only retained samples; non-circular mode
/// discards both filter transients. Wrapped mode is zero phase at sample 0.
pub fn decimate(x : FixedArray[Double], p : FirPlan) -> Decimation? {
  if !p.valid() ||
    x.length() < minimum_input(p) ||
    (p.cyclic && x.length() % p.factor != 0) {
    return None
  }
  guard halfband(p.taps) is Some(b) else { return None }
  let h = (p.taps - 1) / 2
  let delay = h * (p.factor - 1)
  let first = if p.cyclic { 0 } else { delay }
  let mut y = x
  let counts : Array[Int32] = []
  for step = 1; step < p.factor; step = step * 2 {
    let n = y.length()
    let size = if p.cyclic { n / 2 } else { (n - 2 * h + 1) / 2 }
    let out = zeroes(size)
    for j in 0..<size {
      let center = 2 * j + (if p.cyclic { 0 } else { h })
      let mut sum = 0.5 * y[center]
      if center < h || center + h >= n {
        for k = 1; k <= h; k = k + 2 {
          sum = sum +
            b[h + k] * (y[((center - k) % n + n) % n] + y[(center + k) % n])
        }
      } else {
        for k = 1; k <= h; k = k + 2 {
          sum = sum + b[h + k] * (y[center - k] + y[center + k])
        }
      }
      out[j] = sum
    }
    counts.push(size)
    y = out
  }
  Some({ samples: y, counts: FixedArray::from_array(counts[:]), first, delay, })
}

///|
/// Return None if the absolute time origin is too large to distinguish
/// consecutive samples in binary64.
pub fn Decimation::times(
  self : Decimation,
  fs : Double,
  start : Double,
  factor : Int32,
) -> FixedArray[Double]? {
  if !fs.is_finite() || fs <= 0.0 || factor < 2 || factor > 128 {
    return None
  }
  let ts = zeroes(self.samples.length())
  for i in 0..<ts.length() {
    let t = start +
      (self.first.to_double() + i.to_double() * factor.to_double()) / fs
    if !t.is_finite() || (i > 0 && t <= ts[i - 1]) {
      return None
    }
    ts[i] = t
  }
  Some(ts)
}
