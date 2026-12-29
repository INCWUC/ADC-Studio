///|
pub(all) struct Root {
  re : Double
  im : Double
}

///|
pub(all) struct Design {
  zeros : FixedArray[Root]
  poles : FixedArray[Root]
}

///|
pub fn preset(order : Int32) -> Design? {
  if order < 1 || order > 3 {
    return None
  }
  let zeros : FixedArray[Root] = FixedArray::make(order, { re: 1.0, im: 0.0, })
  let poles : FixedArray[Root] = match order {
    1 => [{ re: 0.25, im: 0.0, }]
    2 => [{ re: 0.38, im: 0.36, }, { re: 0.38, im: -0.36, }]
    _ =>
      [
        { re: 0.38, im: 0.36, },
        { re: 0.38, im: -0.36, },
        { re: 0.18, im: 0.0, },
      ]
  }
  Some({ zeros, poles, })
}

///|
pub fn Design::valid(self : Design) -> Bool {
  fn valid_roots(r : FixedArray[Root]) -> Bool {
    let n = r.length()
    n >= 1 &&
    n <= 3 &&
    r.iter().all(fn(pt) { pt.re.abs() <= 1.26 && pt.im.abs() <= 1.26 }) &&
    (
      r.iter().all(fn(pt) { pt.im == 0.0 }) ||
      (
        n >= 2 &&
        r[0].re == r[1].re &&
        r[0].im == -r[1].im &&
        (n < 3 || r[2].im == 0.0)
      )
    )
  }
  valid_roots(self.zeros) &&
  valid_roots(self.poles) &&
  self.zeros.length() == self.poles.length()
}

///|
/// Coefficients of a monic polynomial in z⁻¹ formed from real or conjugate
/// roots. Traverse backwards so each stage can reuse the previous storage.
pub fn polynomial(roots : FixedArray[Root]) -> FixedArray[Double] {
  let n = roots.length()
  let re = FixedArray::make(n + 1, 0.0)
  let im = FixedArray::make(n + 1, 0.0)
  re[0] = 1.0
  for j in 0..<n {
    let z = roots[j]
    for i = j; i >= 0; i = i - 1 {
      re[i + 1] = re[i + 1] - (re[i] * z.re - im[i] * z.im)
      im[i + 1] = im[i + 1] - (re[i] * z.im + im[i] * z.re)
    }
  }
  re
}

///|
/// Squared magnitude from distances on the unit circle.
pub fn root_power(
  z : FixedArray[Root],
  p : FixedArray[Root],
  f : Double,
) -> Double {
  let x = @math.cos(2.0 * @math.PI * f)
  let y = @math.sin(2.0 * @math.PI * f)
  fn product(roots : FixedArray[Root]) -> Double {
    let mut value = 1.0
    for r in roots {
      let dx = x - r.re
      let dy = y - r.im
      value = value * (dx * dx + dy * dy)
    }
    value
  }
  product(z) / Double::max(1.0e-26, product(p))
}

///|
pub(all) struct NtfResponse {
  mag : FixedArray[Double]
  phase : FixedArray[Double]
  peak : Double
  noise : Double
  sqnr : Double
  num : FixedArray[Double]
  den : FixedArray[Double]
}

///|
/// A midpoint integral over the signal band avoids double weighting DC.
pub fn response(
  z : FixedArray[Root],
  p : FixedArray[Root],
  osr : Double,
  bits : Int32,
) -> NtfResponse {
  let n = 4096
  let mag = @dsp.zeroes(n + 1)
  let phase = @dsp.zeroes(n + 1)
  let mut energy = 0.0
  let mut peak = 0.0
  for i in 0..<(n + 1) {
    let f = i.to_double() * 0.5 / n.to_double()
    let power = root_power(z, p, f)
    mag[i] = Double::max(-160.0, @dsp.power_db(power))
    peak = Double::max(peak, power.sqrt())
    phase[i] = phase_degrees(z, p, f)
    if i < n {
      energy = energy +
        root_power(z, p, (i.to_double() + 0.5) * 0.5 / n.to_double() / osr) /
        (n.to_double() * osr)
    }
  }
  let noise = (energy / 12.0).sqrt() * (2.0 / @math.pow(2.0, bits.to_double()))
  {
    mag,
    phase,
    peak,
    noise,
    sqnr: @dsp.power_db(0.5 / (noise * noise)),
    num: polynomial(z),
    den: polynomial(p),
  }
}

///|
fn phase_degrees(
  z : FixedArray[Root],
  p : FixedArray[Root],
  f : Double,
) -> Double {
  let s = @math.sin(2.0 * @math.PI * f)
  let c = @math.cos(2.0 * @math.PI * f)
  fn phase_sum(roots : FixedArray[Root]) -> Double {
    let mut angle = 0.0
    for pt in roots {
      angle += @math.atan2(pt.re * s - pt.im * c, 1.0 - pt.re * c - pt.im * s)
    }
    angle
  }
  let theta = phase_sum(z) - phase_sum(p)
  @math.atan2(@math.sin(theta), @math.cos(theta)) * 180.0 / @math.PI
}
