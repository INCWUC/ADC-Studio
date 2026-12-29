///|
/// Separate deterministic streams for comparator, sample, residue and clock.
/// Use 32-bit wraparound on every target, including the browser.
fn mix(n : Int32) -> Int32 {
  let x = n.reinterpret_as_uint()
  let a = (x ^ (x >> 16)) * 0x7feb352dU
  let b = (a ^ (a >> 15)) * 0x846ca68bU
  let r = (b ^ (b >> 16)).reinterpret_as_int()
  if r == 0 {
    1
  } else {
    r
  }
}

///|
fn comparison(p : LoopConfig, index : Int32) -> (() -> Double)? {
  if p.noise == 0.0 {
    return None
  }
  let draw = @dsp.normal(mix(p.seed * -1640531535 + index))
  Some(fn() { draw() * p.noise })
}

///|
pub fn thermal_noise(p : LoopConfig, a : @sar.Network) -> Double {
  (1.380649e-23 * (p.temperature + 273.15) / (p.cs * 1.0e-15)).sqrt() *
  (1 << a.c.bits).to_double() /
  a.c.vref
}

///|
pub(all) struct LoopRun {
  samples : FixedArray[Double]
  bin : Int32
  fin : Double
  input : FixedArray[Double]
  ef : FixedArray[Double]
  ci : FixedArray[Double]
  residue : FixedArray[Double]
  stored : FixedArray[Double]
  dac : FixedArray[Double]
  firstState : FixedArray[Double]
  secondState : FixedArray[Double]
  masks : FixedArray[Int32]
  flags : FixedArray[Int32]
  clips : Int32
  limited : Int32
  rail : Int32
  peak : Double
  startup : Int32
  sigma : Double
  rms : Double
}

///|
#cfg(target="js")
extern "js" fn flags(n : Int32) -> FixedArray[Int32] =
  #| (n) => new Uint8Array(n)

///|
#cfg(not(target="js"))
fn flags(n : Int32) -> FixedArray[Int32] {
  FixedArray::make(n, 0)
}

///|
#cfg(target="js")
extern "js" fn masks(n : Int32) -> FixedArray[Int32] =
  #| (n) => new Uint32Array(n)

///|
#cfg(not(target="js"))
fn masks(n : Int32) -> FixedArray[Int32] {
  FixedArray::make(n, 0)
}

///|
/// Convert one deterministic comparison and retain its trial-by-trial log.
pub fn replay(
  p : LoopConfig,
  a : @sar.Network,
  index : Int32,
  input : Double,
) -> FixedArray[@sar.Step] {
  let rows : Array[@sar.Step] = []
  ignore(
    @sar.convert(a, input, Some(fn(v) { rows.push(v) }), comparison(p, index)),
  )
  FixedArray::from_array(rows[:])
}

///|
#derive(Debug)
pub suberror LoopError {
  Limit(String)
}

///|
/// Simulate the switched SAR in nominal LSB. Feedback sees only the physical
/// DAC. Digital calibration and rounding happen strictly after that tap.
pub fn run_loop(p : LoopConfig, a : @sar.Network) -> LoopRun raise LoopError {
  if !p.valid() {
    raise Limit(
      "闭环设计参数无效，请检查位数、OSR、相干频点和噪声设置。",
    )
  }
  let t = transfer(p)
  if t.poles >= 1.0 {
    raise Limit(
      "线性闭环极点位于单位圆上或圆外。请降低积分增益、减小泄漏或调整 NTF。",
    )
  }
  if p.output == "calibrated" && (!p.shared || a.c.fit != "manual") {
    raise Limit(
      "请先在「数字校准」中转入手动微调，或改用标称位权。",
    )
  }
  let n = p.n
  let bin = loop_bin(p)
  let cycles = bin.to_double()
  let count = n.to_double()
  let fin = a.c.fs * 1.0e6 * cycles / count
  let levels = (1 << a.c.bits).to_double()
  let input = @dsp.zeroes(n)
  let dac = @dsp.zeroes(n)
  let residue = @dsp.zeroes(n)
  let ef = @dsp.zeroes(n)
  let ci = @dsp.zeroes(n)
  let masks = masks(n)
  let flags = flags(n)
  let samples = @dsp.zeroes(n)
  let first_state = @dsp.zeroes(n)
  let second_state = @dsp.zeroes(n)
  let stored = @dsp.zeroes(n)
  let history = @dsp.zeroes(3)
  let past = @dsp.zeroes(3)
  let sigma = @math.hypot(
    p.sampleNoise,
    if p.thermal {
      thermal_noise(p, a)
    } else {
      0.0
    },
  )
  let read = @dsp.normal(mix(p.seed + 397))
  let clock = @dsp.normal(mix(p.seed + 9421))
  let store = @dsp.normal(mix(p.seed + 703))
  let amplitude = levels * @dsp.amplitude(p.level) / 2.0
  let mut s1 = 0.0
  let mut s2 = 0.0
  let mut clips = 0
  let mut limited = 0
  let mut startup = 0
  let mut rail = 0
  let mut peak = 0.0
  let mut power = 0.0
  let mut hit = false
  fn bound(x : Double) -> Double raise LoopError {
    if p.limit != 0.0 && x.abs() > p.limit {
      hit = true
      return if x < 0.0 { -p.limit } else { p.limit }
    }
    if !x.is_finite() || x.abs() > 32.0 * levels {
      raise Limit(
        "反馈或积分状态超过 32 倍满量程，已中止本次仿真。请降低幅度或增益。",
      )
    }
    x
  }
  for i = -p.warm; i < n; i = i + 1 {
    hit = false
    let jitter = if p.jitter != 0.0 {
      clock() * p.jitter * 1.0e-12 * fin
    } else {
      0.0
    }
    let theta = 2.0 * @math.PI * (cycles * i.to_double() / count + jitter)
    let x = levels / 2.0 +
      amplitude * @math.sin(theta) +
      (if sigma != 0.0 { read() * sigma } else { 0.0 })
    let mut f = 0.0
    for k in 1..<t.ef_num.length() {
      let coeff = if k < t.ef_den.length() { t.ef_den[k] } else { 0.0 }
      f = f + ((coeff - t.ef_num[k]) * history[k - 1] - coeff * past[k - 1])
    }
    f = bound(f)
    let h = bound(
      match t.ciOrder {
        2 => 2.0 * t.ciGain * s1 + t.ciGain * t.ciGain * s2
        1 => t.ciGain * s1
        _ => 0.0
      },
    )
    let u = x + f
    let v = u + h
    let decision = @sar.convert(a, v, None, comparison(p, i))
    let analog = decision.dac + 0.5
    let e = u -
      analog +
      (if p.resNoise != 0.0 && p.architecture != "SAR" {
        store() * p.resNoise
      } else {
        0.0
      })
    let raw = match p.output {
      "physical" => decision.dac
      "calibrated" => @sar.reconstruct(decision.mask, a.c.correction)
      _ => decision.word
    }
    let w = if p.quantized { (raw + 0.5).floor() } else { raw }
    let clipped = v < 0.0 || v >= levels
    let old1 = s1
    let old2 = s2
    if t.ciOrder == 2 {
      s2 = bound(t.a * s2 + s1)
    }
    if t.ciOrder > 0 {
      s1 = bound(t.a * s1 + e)
    }
    if t.ef_num.length() > 1 {
      for j = t.ef_num.length() - 2; j > 0; j = j - 1 {
        history[j] = history[j - 1]
        past[j] = past[j - 1]
      }
      history[0] = e
      past[0] = f
    }
    if i < 0 {
      if hit || clipped {
        startup = startup + 1
      }
      continue
    }
    let saturated = w < 0.0 || w > levels - 1.0
    if clipped {
      clips = clips + 1
      flags[i] = flags[i] | 1
    }
    if hit {
      limited = limited + 1
      flags[i] = flags[i] | 2
    }
    if saturated {
      rail = rail + 1
      flags[i] = flags[i] | 4
    }
    masks[i] = decision.mask
    samples[i] = 2.0 *
      (Double::min(levels - 1.0, Double::max(0.0, w)) + 0.5) /
      levels -
      1.0
    input[i] = x
    ef[i] = f
    ci[i] = h
    first_state[i] = old1
    second_state[i] = old2
    dac[i] = analog
    residue[i] = v - analog
    stored[i] = e
    power = power + residue[i] * residue[i]
    peak = Double::max(peak, (f + h).abs())
  }
  {
    samples,
    bin,
    fin,
    input,
    ef,
    ci,
    residue,
    stored,
    dac,
    firstState: first_state,
    secondState: second_state,
    masks,
    flags,
    clips,
    limited,
    rail,
    peak,
    startup,
    sigma,
    rms: (power / count).sqrt(),
  }
}
