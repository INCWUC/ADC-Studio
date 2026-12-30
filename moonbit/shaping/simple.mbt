///|
pub(all) struct SimpleModel {
  architecture : String
  bits : Int32
  osr : Double
  level : Double
  gain : Double
  leak : Double
  noise : Double
  cap : Double
  alpha : Double
  seed : Int32
}

///|
pub(all) struct SimpleRecord {
  signal : FixedArray[Double]
  residual : FixedArray[Double]
  state : FixedArray[Double]
  clips : Int32
  bin : Int32
}

///|
/// Fast exploratory AR/EF model with explicit DAC mismatch, ideal sample
/// spacing and 256 warm-up conversions. Full timing models use run_loop.
pub fn simulate(p : SimpleModel, n : Int32) -> SimpleRecord? {
  if p.bits < 1 ||
    p.bits > 30 ||
    p.osr < 1.0 ||
    n <= 0 ||
    n > 2097152 ||
    !(p.architecture is ("SAR" | "EF1" | "EF2" | "EF3" | "CIFF" | "Passive")) ||
    !p.osr.is_finite() ||
    !p.level.is_finite() ||
    !p.gain.is_finite() ||
    !p.leak.is_finite() ||
    !p.noise.is_finite() ||
    !p.cap.is_finite() ||
    !p.alpha.is_finite() {
    return None
  }
  let signal = @dsp.zeroes(n)
  let residual = @dsp.zeroes(n)
  let state = @dsp.zeroes(n)
  let bin = Int32::max(
    3,
    (0.2 * n.to_double() / 2.0 / p.osr + 0.5).floor().to_int() * 2 + 1,
  )
  let rng = @dsp.normal(p.seed)
  let level = @dsp.amplitude(p.level)
  let lsb = 2.0 / @math.pow(2.0, p.bits.to_double())
  let mut ref_value = 0.0
  let errors = FixedArray::makei(p.bits, fn(i) {
    let weight = (1 << i).to_double()
    let v = weight + p.cap / 100.0 * weight.sqrt() * rng()
    ref_value = ref_value + v
    v
  })
  ref_value = 1.0 + ref_value
  if !level.is_finite() || !ref_value.is_finite() || ref_value == 0.0 {
    return None
  }
  let mut s = 0.0
  let mut r1 = 0.0
  let mut r2 = 0.0
  let mut r3 = 0.0
  let mut clips = 0
  let g = p.gain * (1.0 - p.leak)
  for i = -256; i < n; i = i + 1 {
    let x = level *
      @math.sin(
        2.0 * @math.PI * bin.to_double() * i.to_double() / n.to_double(),
      )
    let comparator = p.noise * lsb * rng()
    let raw = match p.architecture {
      "EF1" => g * r1
      "EF2" => 2.0 * g * r1 - g * g * r2
      "EF3" => 3.0 * g * r1 - 3.0 * g * g * r2 + g * g * g * r3
      "CIFF" => p.gain * s
      "Passive" => p.gain * p.alpha * r1
      _ => 0.0
    }
    let fb = Double::max(-32.0, Double::min(32.0, raw))
    let v = x + fb + comparator
    if !v.is_finite() {
      return None
    }
    let mut code = 0
    let mut dac = 0.0
    for b = p.bits - 1; b >= 0; b = b - 1 {
      if v >= 2.0 * (dac + errors[b]) / ref_value - 1.0 {
        dac = dac + errors[b]
        code = code + (1 << b)
      }
    }
    let y = (code.to_double() + 0.5) * lsb - 1.0
    let analog = (dac + 0.5) * 2.0 / ref_value - 1.0
    let e = x + fb - analog
    if p.architecture == "CIFF" {
      s = (1.0 - p.leak) * s + x - analog
    }
    r3 = r2
    r2 = r1
    r1 = (if p.architecture == "Passive" { 1.0 - p.leak } else { 1.0 }) * e
    if i >= 0 {
      signal[i] = y
      residual[i] = e / lsb
      state[i] = fb / lsb
      if v >= 1.0 || v < -1.0 {
        clips = clips + 1
      }
    }
  }
  Some({ signal, residual, state, clips, bin, })
}

///|
pub(all) struct Feedback {
  samples : FixedArray[Double]
  clipped : Int32
  peak : Double
}

///|
/// Real monic NTF B/A: feedback is (A-B)/A times residual.
pub fn feedback(
  a : FixedArray[Double],
  b : FixedArray[Double],
  bits : Int32,
  osr : Double,
  level : Double,
  n : Int32,
) -> Feedback? {
  if n <= 0 ||
    n > 2097152 ||
    osr < 1.0 ||
    !osr.is_finite() ||
    !level.is_finite() ||
    bits < 1 ||
    bits > 32 ||
    a.length() == 0 ||
    b.length() != a.length() ||
    a[0] != 1.0 ||
    b[0] != 1.0 ||
    !a.iter().all(fn(x) { x.is_finite() }) ||
    !b.iter().all(fn(x) { x.is_finite() }) {
    return None
  }
  let levels = @math.pow(2.0, bits.to_double())
  let lsb = 2.0 / levels
  let bin = excitation_bin(n, osr)
  let samples = @dsp.zeroes(n)
  let r = @dsp.zeroes(a.length())
  let past = @dsp.zeroes(a.length())
  let mut clipped = 0
  let mut peak = 0.0
  let amplitude = @dsp.amplitude(level)
  for i = -512; i < n; i = i + 1 {
    let x = amplitude *
      @math.sin(
        2.0 * @math.PI * bin.to_double() * i.to_double() / n.to_double(),
      )
    let mut f = 0.0
    for k in 1..<a.length() {
      f = f + ((a[k] - b[k]) * r[k] - a[k] * past[k])
    }
    let v = x + f
    if !v.is_finite() || v.abs() > 32.0 {
      return None
    }
    let q = (
        Double::min(levels - 1.0, Double::max(0.0, ((v + 1.0) / lsb).floor())) +
        0.5
      ) *
      lsb -
      1.0
    for k = a.length() - 1; k > 1; k = k - 1 {
      past[k] = past[k - 1]
      r[k] = r[k - 1]
    }
    if a.length() > 1 {
      past[1] = f
      r[1] = v - q
    }
    if i >= 0 {
      samples[i] = q
      peak = Double::max(peak, f.abs() / lsb)
      if v.abs() >= 1.0 {
        clipped = clipped + 1
      }
    }
  }
  Some({ samples, clipped, peak, })
}
