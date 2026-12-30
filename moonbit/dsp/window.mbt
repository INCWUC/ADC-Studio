///|
/// Coefficients for *periodic* cosine-sum windows. Keep the signed coefficients
/// public so exported scripts and the in-browser transform agree exactly.
pub fn window_coefficients(name : String) -> FixedArray[Double] {
  match name {
    "Hann" => [0.5, -0.5]
    "Hamming" => [0.54, -0.46]
    "Blackman-Harris" => [0.35875, -0.48829, 0.14128, -0.01168]
    "BH7" =>
      [
        0.27105140069342, -0.43329793923448, 0.21812299954311, -0.06592544638803,
        0.01081174209837, -0.00077658482522, 0.00001388721735,
      ]
    "Rectangular" => [1.0]
    _ => []
  }
}

///|
/// Default half-width in DFT bins. An exactly coherent rectangular
/// window needs only the central bin. Callers validate the window name
/// with window_coefficients first if it comes from an untrusted file.
pub fn window_radius(name : String) -> Int32 {
  if name == "Rectangular" {
    0
  } else {
    window_coefficients(name).length()
  }
}

///|
pub(all) struct Taper {
  samples : FixedArray[Double]
  sum : Double
  energy : Double
  enbw : Double
}

///|
pub fn taper(name : String, n : Int32) -> Taper? {
  let coeff = window_coefficients(name)
  if n < 2 || n > 1048576 || coeff.length() == 0 {
    return None
  }
  let samples = zeroes(n)
  let mut sum = 0.0
  let mut energy = 0.0
  for i in 0..<n {
    let x = 2.0 * @math.PI * i.to_double() / n.to_double()
    let mut y = coeff[0]
    for k in 1..<coeff.length() {
      y = y + coeff[k] * @math.cos(k.to_double() * x)
    }
    samples[i] = y
    sum = sum + y
    energy = energy + y * y
  }
  if energy <= 0.0 || sum == 0.0 {
    return None
  }
  Some({ samples, sum, energy, enbw: n.to_double() * energy / (sum * sum), })
}

///|
/// A periodic cosine sum translates the Dirichlet kernel. Evaluate both
/// sidebands so that asymmetric windows are never approximated by a parabola.
fn response(co : FixedArray[Double], q : Double, n : Double) -> Double {
  let mut re = 0.0
  let mut im = 0.0
  for m = 1 - co.length(); m < co.length(); m = m + 1 {
    let u = (q - m.to_double()) * @math.PI
    let scale = if m == 0 { co[0] } else { co[m.abs()] / 2.0 }
    let a = scale *
      (if u.abs() < 1.0e-13 {
        1.0
      } else {
        @math.sin(u) / (n * @math.sin(u / n))
      })
    re = re + a * @math.cos(u * (1.0 - 1.0 / n))
    im = im + a * @math.sin(u * (1.0 - 1.0 / n))
  }
  re * re + im * im
}

///|
/// Return a signed fractional bin in [-0.5,0.5]. A rectangular window or
/// an edge without both neighbours supplies no offset estimate.
pub fn peak_offset(
  name : String,
  power : FixedArray[Double],
  k : Int32,
  n : Int32,
) -> Double {
  if k <= 1 ||
    k >= power.length() - 1 ||
    k >= n / 2 ||
    name == "Rectangular" ||
    power[k] == 0.0 {
    return 0.0
  }
  let observed = (power[k + 1] - power[k - 1]) /
    (power[k] + power[k - 1] + power[k + 1])
  if observed.abs() < 1.0e-12 {
    return 0.0
  }
  let co = window_coefficients(name)
  if co.length() == 0 {
    return 0.0
  }
  let mut lo = 0.0
  let mut hi = 0.5
  for _ in 0..<22 {
    let d = (lo + hi) * 0.5
    let a = response(co, 1.0 - d, n.to_double())
    let b = response(co, 1.0 + d, n.to_double())
    if (a - b) / (a + b + response(co, d, n.to_double())) < observed.abs() {
      lo = d
    } else {
      hi = d
    }
  }
  (if observed < 0.0 { -1.0 } else { 1.0 }) * (lo + hi) * 0.5
}
