///|
/// Options use the same units as ADC Studio project files. Span is peak
/// to peak in volts, peak and center are the calibrated source parameters.
pub(all) struct Options {
  mode : String
  fit : String
  bits : Int32
  span : Double
  known : Bool
  peak : Double
  center : Double
  dnlLimit : Double
  inlLimit : Double
  offsetLimit : Double
  gainLimit : Double
}

///|
pub(all) struct Density {
  count : FixedArray[Double]
  percent : FixedArray[Double]
  transition : FixedArray[Double]
  dnl : FixedArray[Double]
  inl : FixedArray[Double]
  expected : FixedArray[Double]
  first : Int32
  last : Int32
  lo : Int32
  hi : Int32
  total : Double
  full : Bool
  lsb : Double
  mean : Double
  sigma : Double
  empty : FixedArray[Int32]
  suspect : FixedArray[Int32]
  wide : FixedArray[Int32]
  dMin : Double
  dMax : Double
  iMin : Double
  iMax : Double
  dPeak : Double
  iPeak : Double
  offset : Double
  gain : Double
  minExpected : Double
  qualified : Bool
  grade : (Double, Double) -> String
  status : String
}

///|
pub const MIN_HITS : Int32 = 16

///|
/// Count full-scale normalized samples. The top rail maps to the final code.
pub fn histogram(
  samples : FixedArray[Double],
  bits : Int32,
) -> FixedArray[Double]? {
  if bits < 1 || bits > 16 {
    return None
  }
  let n = 1 << bits
  let scale = n.to_double() * 0.5
  let counts = @dsp.zeroes(n)
  for v in samples {
    if v.is_nan() {
      continue
    }
    let k = if v >= 1.0 {
      n - 1
    } else if v <= -1.0 {
      0
    } else {
      ((v + 1.0) * scale).floor().to_int()
    }
    counts[k] = counts[k] + 1.0
  }
  Some(counts)
}

///|
fn cdf(x : Double, sine : Bool) -> Double {
  let u = Double::min(1.0, Double::max(x, -1.0))
  if sine {
    0.5 + @math.asin(u) / @math.PI
  } else {
    (u + 1.0) / 2.0
  }
}

///|
fn gaussian(x : Double) -> Double {
  let t = 1.0 / (1.0 + 0.2316419 * x.abs())
  let p = 0.3989422804014327 *
    @math.exp(-x * x / 2.0) *
    t *
    (
      0.31938153 +
      t *
      (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t)))
    )
  if x >= 0.0 {
    1.0 - p
  } else {
    p
  }
}

///|
/// Generate the demonstration distribution from deterministic quantiles.
pub fn example_counts(bits : Int32, mode : String) -> FixedArray[Double]? {
  if bits < 2 || bits > 16 {
    return None
  }
  let n = 1 << bits
  let size = n.to_double()
  let c = @dsp.zeroes(n)
  if mode == "dc" {
    let rng = @dsp.normal(471)
    for _ in 0..<32768 {
      let k = Int32::min(
        n - 1,
        Int32::max(0, (size * 0.51 + 1.45 * rng() + 0.5).floor().to_int()),
      )
      c[k] = c[k] + 1.0
    }
  } else {
    let total = size * 256.0
    let mut last = 0.0
    for k in 1..<n {
      let t = k.to_double()
      let x = t +
        0.42 +
        0.78 * t / size +
        0.49 * @math.sin(12.0 * @math.PI * t / size) +
        0.126 * @math.sin(2.5 * t)
      let sum = (total * cdf((2.0 * x / size - 1.0) / 1.04, mode == "sine") +
      0.5).floor()
      c[k - 1] = sum - last
      last = sum
    }
    c[n - 1] = total - last
  }
  Some(c)
}

///|
fn fit_line(
  t : FixedArray[Double],
  lo : Int32,
  hi : Int32,
  best : Bool,
) -> (Double, Double) {
  let mid = (lo + hi).to_double() / 2.0
  if !best {
    let slope = (t[hi] - t[lo]) / (hi - lo).to_double()
    return (slope, t[lo] - lo.to_double() * slope)
  }
  let mut sx = 0.0
  let mut ss = 0.0
  let mut sy = 0.0
  for k in lo..<(hi + 1) {
    let dx = k.to_double() - mid
    sx = sx + dx * t[k]
    ss = ss + dx * dx
    sy = sy + t[k]
  }
  let slope = sx / ss
  (slope, sy / (hi - lo + 1).to_double() - mid * slope)
}

///|
/// Reconstruct transitions using the inverse stimulus CDF. Outer rails do
/// not estimate code width. Distinguish an unobserved code from a statistically
/// supported missing-code candidate. Sigma is the population deviation.
pub fn measure(
  count : FixedArray[Double],
  o : Options,
  valid_bits : Bool,
) -> Density? {
  let n = count.length()
  if o.bits < 2 ||
    o.bits > 16 ||
    n != 1 << o.bits ||
    !(o.span > 0.0 && o.peak > 0.0) {
    return None
  }
  let mut total = 0.0
  let mut weighted = 0.0
  for i in 0..<n {
    let v = count[i]
    if v < 0.0 || !v.is_finite() {
      return None
    }
    total = total + v
    weighted = weighted + i.to_double() * v
  }
  if total <= 0.0 || !total.is_finite() {
    return None
  }
  let mut first = 0
  let mut last = n - 1
  while count[first] == 0.0 {
    first = first + 1
  }
  while count[last] == 0.0 {
    last = last - 1
  }
  let lo = first + 1
  let hi = last
  let full = first == 0 && last == n - 1
  let dc = o.mode == "dc"
  let sine = o.mode == "sine"
  let lsb = o.span / n.to_double()
  let mean = weighted / total
  let mut variance = 0.0
  let percent = @dsp.zeroes(n)
  for i in 0..<n {
    let d = i.to_double() - mean
    variance = variance + count[i] * (d * d)
    percent[i] = 100.0 * count[i] / total
  }
  let sigma = (variance / total).sqrt()
  let nan = @double.not_a_number
  fn series() -> FixedArray[Double] {
    let a = @dsp.zeroes(n)
    a.fill(nan)
    a
  }
  let dnl = series()
  let inl = series()
  let transition = series()
  let expected = series()
  let mut d_min = nan
  let mut d_max = nan
  let mut i_min = nan
  let mut i_max = nan
  let mut offset = nan
  let mut gain = nan
  let mut min_expected = nan
  let empty : Array[Int32] = []
  let suspect : Array[Int32] = []
  let wide : Array[Int32] = []
  if dc && sigma > 0.0 {
    for k in first..<(last + 1) {
      let t = k.to_double()
      expected[k] = total *
        (
          gaussian((t + 0.5 - mean) / sigma) -
          gaussian((t - 0.5 - mean) / sigma)
        )
    }
  }
  if !dc && hi - lo >= 2 {
    let mut cum = 0.0
    for k in lo..<(hi + 1) {
      cum = cum + count[k - 1]
      let f = cum / total
      transition[k] = if sine {
        -@math.cos(@math.PI * f)
      } else {
        2.0 * f - 1.0
      }
    }
    let (slope, intercept) = fit_line(transition, lo, hi, o.fit == "best")
    if slope > 0.0 {
      d_min = @double.infinity
      d_max = @double.neg_infinity
      i_min = @double.infinity
      i_max = @double.neg_infinity
      min_expected = @double.infinity
      for k in lo..<(hi + 1) {
        let t = transition[k]
        let ideal = intercept + slope * k.to_double()
        inl[k] = (t - ideal) / slope
        i_min = Double::min(i_min, inl[k])
        i_max = Double::max(i_max, inl[k])
        if k < hi {
          dnl[k] = (transition[k + 1] - t) / slope - 1.0
          d_min = Double::min(d_min, dnl[k])
          d_max = Double::max(d_max, dnl[k])
          expected[k] = total * (cdf(ideal + slope, sine) - cdf(ideal, sine))
          min_expected = Double::min(min_expected, expected[k])
          if count[k] == 0.0 {
            empty.push(k)
            if expected[k] >= MIN_HITS.to_double() {
              suspect.push(k)
            }
          } else if dnl[k].abs() >= o.dnlLimit {
            wide.push(k)
          }
        }
        transition[k] = if o.known {
          (o.center + o.peak * t + o.span / 2.0) / lsb
        } else {
          k.to_double() + inl[k]
        }
      }
      if full && o.known {
        offset = transition[1] - 1.0
        gain = transition[n - 1] - transition[1] - (n - 2).to_double()
      }
    }
  }
  let d_peak = Double::max(-d_min, d_max)
  let i_peak = Double::max(-i_min, i_max)
  let qualified = valid_bits && full && min_expected >= MIN_HITS.to_double()
  fn grade(x : Double, limit : Double) -> String {
    if !qualified || !x.is_finite() {
      "需复核"
    } else if x.abs() >= limit {
      "未达标"
    } else {
      "达标"
    }
  }
  let status = if !qualified {
    "需复核"
  } else if suspect.length() > 0 ||
    wide.length() > 0 ||
    i_peak >= o.inlLimit ||
    offset.abs() >= o.offsetLimit ||
    gain.abs() >= o.gainLimit {
    "未达标"
  } else {
    "达标"
  }
  Some({
    count,
    percent,
    transition,
    dnl,
    inl,
    expected,
    first,
    last,
    lo,
    hi,
    total,
    full,
    lsb,
    mean,
    sigma,
    empty: FixedArray::from_array(empty[:]),
    suspect: FixedArray::from_array(suspect[:]),
    wide: FixedArray::from_array(wide[:]),
    dMin: d_min,
    dMax: d_max,
    iMin: i_min,
    iMax: i_max,
    dPeak: d_peak,
    iPeak: i_peak,
    offset,
    gain,
    minExpected: min_expected,
    qualified,
    grade,
    status,
  })
}

///|
/// End-point-normalized ramp summary, excluding both saturated rails.
pub(all) struct Interior {
  dnl : FixedArray[Double]
  inl : FixedArray[Double]
  mean : Double
  missing : Int32
}

///|
pub fn interior(counts : FixedArray[Double]) -> Interior? {
  let size = counts.length() - 2
  if size <= 0 {
    return None
  }
  let mut total = 0.0
  for i in 1..<(size + 1) {
    total = total + counts[i]
  }
  let mean = total / size.to_double()
  let dnl = @dsp.zeroes(size)
  let inl = @dsp.zeroes(size + 1)
  let mut missing = 0
  for i in 0..<size {
    dnl[i] = if mean == 0.0 { 0.0 } else { counts[i + 1] / mean - 1.0 }
    inl[i + 1] = inl[i] + dnl[i]
    if counts[i + 1] == 0.0 {
      missing = missing + 1
    }
  }
  Some({ dnl, inl, mean, missing, })
}
