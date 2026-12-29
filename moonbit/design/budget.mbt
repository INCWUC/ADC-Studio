///|
pub(all) struct Sampling {
  m : Int32
  fin : Double
  time : Double
  df : Double
  neighbors : FixedArray[Int32]
}

///|
fn gcd(x : Int32, y : Int32) -> Int32 {
  let mut a = x
  let mut b = y
  while b != 0 {
    let r = a % b
    a = b
    b = r
  }
  a
}

///|
/// Coprime cycles minimize repeated phase positions in a coherent test.
/// Equal-distance solutions prefer the larger bin, below Nyquist.
pub fn coherent(fs : Double, n : Int32, target : Double) -> Sampling? {
  if fs <= 0.0 || !fs.is_finite() || n < 3 || n > 2097152 || !target.is_finite() {
    return None
  }
  let limit = (n + 1) / 2 - 1
  let center = Double::min(
    limit.to_double(),
    Double::max(1.0, target * n.to_double() / fs),
  )
  let mid = (center + 0.5).floor().to_int()
  let candidates : Array[Int32] = []
  for d = 0; d <= limit && candidates.length() < 7; d = d + 1 {
    if mid + d <= limit && gcd(mid + d, n) == 1 {
      candidates.push(mid + d)
    }
    if d > 0 && mid - d >= 1 && gcd(mid - d, n) == 1 {
      candidates.push(mid - d)
    }
  }
  candidates.sort_by(fn(a, b) {
    let order = (a.to_double() - center)
      .abs()
      .compare((b.to_double() - center).abs())
    if order == 0 {
      b - a
    } else {
      order
    }
  })
  let m = candidates[0]
  let neighbors = FixedArray::makei(Int32::min(5, candidates.length()), fn(i) {
    candidates[i]
  })
  neighbors.sort()
  Some({
    m,
    fin: fs * m.to_double() / n.to_double(),
    time: n.to_double() / fs,
    df: fs / n.to_double(),
    neighbors,
  })
}

///|
pub(all) struct Fom {
  bits : Double
  schreier : Double
  walden : Double
}

///|
/// Use effective sampling rate 2*BW. Power is in W, bandwidth in Hz.
/// Walden is in fJ per step and Schreier uses SNDR, not dynamic range.
pub fn fom(sndr : Double, bw : Double, power : Double) -> Fom {
  let bits = (sndr - 1.76) / 6.02
  {
    bits,
    schreier: sndr + 10.0 * @math.log10(bw / power),
    walden: power * 1.0e15 / (2.0 * bw * @math.pow(2.0, bits)),
  }
}

///|
pub(all) struct NoiseBudget {
  target : Double
  e : Double
  fs : Double
  jitter : Double
  kT : Double
}

///|
pub fn budget(
  enob : Double,
  fspp : Double,
  bw : Double,
  osr : Double,
  temp : Double,
  freq : Double,
) -> NoiseBudget {
  let target = 6.02 * enob + 1.76
  let rms = fspp / (2.0 * 2.0.sqrt())
  let fraction = @dsp.amplitude(-target)
  {
    target,
    e: rms * fraction,
    fs: 2.0 * bw * osr,
    jitter: fraction / (2.0 * @math.PI * freq),
    kT: 1.380649e-23 * (temp + 273.15),
  }
}

///|
pub(all) struct Settling {
  duration : Double
  tauMax : Double
  bandwidth : Double
}

///|
/// A full-scale first-order step has to decay to half a nominal LSB.
pub fn settling(fs : Double, bits : Double, allocation : Double) -> Settling {
  let duration = allocation / (fs * bits)
  let tau_max = duration / ((bits + 1.0) * @math.ln(2.0))
  { duration, tauMax: tau_max, bandwidth: 1.0 / (2.0 * @math.PI * tau_max), }
}

///|
/// Power sweep over +/- one decade. Endpoints and the operating point
/// are sampled exactly. All inputs use Hz, dB and W.
pub fn fom_sweep(
  sndr : Double,
  bw : Double,
  power : Double,
  schreier : Bool,
) -> FixedArray[Double] {
  if !sndr.is_finite() ||
    !bw.is_finite() ||
    !power.is_finite() ||
    bw <= 0.0 ||
    power <= 0.0 {
    return []
  }
  FixedArray::makei(241, fn(i) {
    let next = fom(
      sndr,
      bw,
      power * @math.pow(10.0, i.to_double() / 120.0 - 1.0),
    )
    if schreier {
      next.schreier
    } else {
      next.walden
    }
  })
}
