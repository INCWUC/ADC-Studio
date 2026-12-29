///|
/// Keep real coefficients while editing the Z plane. A change on either
/// side of a complex pair changes both roots, including when dragged
/// back onto the real axis. The third root always stays real.
pub fn Design::edit_root(
  self : Design,
  index : Int32,
  x : Double,
  y : Double,
  round : (Double) -> Double,
) -> Design {
  let n = self.zeros.length()
  if index < 0 ||
    index >= 2 * n ||
    self.poles.length() != n ||
    !x.is_finite() ||
    !y.is_finite() {
    return self
  }
  let poles = index >= n
  let roots = if poles { self.poles.copy() } else { self.zeros.copy() }
  let k = index % n
  fn clamp(v : Double) -> Double {
    round(Double::min(1.26, Double::max(-1.26, v)))
  }
  let re = clamp(x)
  let im = if n < 2 || k >= 2 { 0.0 } else { clamp(y) }
  roots[k] = { re, im, }
  if n >= 2 && k < 2 && (im != 0.0 || roots[1 - k].im != 0.0) {
    roots[1 - k] = { re, im: -im, }
  }
  if poles {
    { ..self, poles: roots, }
  } else {
    { ..self, zeros: roots, }
  }
}

///|
pub fn Design::max_radius(self : Design) -> Double {
  let mut radius = 0.0
  for p in self.poles {
    radius = Double::max(radius, @math.hypot(p.re, p.im))
  }
  radius
}

///|
pub fn Design::log_response(
  self : Design,
  magnitude : Bool,
) -> FixedArray[Double] {
  let values = @dsp.zeroes(2049)
  for i in 0..<2049 {
    let f = @math.pow(10.0, -4.0 + @math.log10(5000.0) * i.to_double() / 2048.0)
    values[i] = if magnitude {
      Double::max(-160.0, @dsp.power_db(root_power(self.zeros, self.poles, f)))
    } else {
      phase_degrees(self.zeros, self.poles, f)
    }
  }
  values
}

///|
/// Bounded grid search with fixed zeros. Reject high peaks on a cheap
/// grid, then re-check the chosen candidate on the full response grid.
/// The energy is the sum at band midpoints, independent of FFT size.
pub fn Design::search_poles(
  self : Design,
  osr : Int32,
  bits : Int32,
  bound : Double,
) -> Design? {
  if !self.valid() ||
    osr < 1 ||
    bits < 1 ||
    bits > 32 ||
    !bound.is_finite() ||
    bound <= 0.0 {
    return None
  }
  let n = self.zeros.length()
  let mut best_value = @double.infinity
  let mut best = None
  let maximum = (bound + 1.0e-7) * (bound + 1.0e-7)
  fn consider(poles : FixedArray[Root]) -> Unit {
    for k in 0..<=128 {
      if root_power(self.zeros, poles, k.to_double() / 256.0) > maximum {
        return
      }
    }
    let mut energy = 0.0
    for k in 0..<128 {
      let f = (k.to_double() + 0.5) / (256.0 * osr.to_double())
      energy += root_power(self.zeros, poles, f)
    }
    if energy < best_value {
      best_value = energy
      best = Some(poles)
    }
  }
  for i in -12..<20 {
    let re = i.to_double() / 20.0
    if n == 1 {
      consider([{ re, im: 0, }])
      continue
    }
    for j in 0..<19 {
      let im = j.to_double() / 20.0
      if @math.hypot(re, im) > 0.96 {
        continue
      }
      let p : Root = { re, im, }
      let q : Root = { re, im: -im, }
      if n == 3 {
        consider([p, q, { re: 0.2, im: 0, }])
      } else {
        consider([p, q])
      }
    }
  }
  guard best is Some(poles) else { return None }
  let verified = response(self.zeros, poles, osr.to_double(), bits)
  if verified.peak > bound + 1.0e-6 {
    None
  } else {
    Some({ ..self, poles, })
  }
}

///|
/// Per-bin expected power for a full-scale normalized, white quantizer.
/// This overlay is expressed in dBFS/bin, not as integrated in-band noise.
pub fn Design::noise_bins(
  self : Design,
  n : Int32,
  bits : Int32,
) -> FixedArray[Double] {
  if n < 2 || n > 1048576 || bits < 1 || bits > 32 {
    return []
  }
  let data = @dsp.zeroes(n / 2 + 1)
  let q = 2.0 / @math.pow(2.0, bits.to_double())
  for i in 0..<data.length() {
    let power = root_power(
      self.zeros,
      self.poles,
      i.to_double() / n.to_double(),
    )
    data[i] = @dsp.power_db(power * 4.0 * (q * q) / 12.0 / n.to_double())
  }
  data
}
