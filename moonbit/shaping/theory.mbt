///|
/// Nonlinear simulation parameters. Clock jitter is in ps; all additive
/// noises and state saturation limits use nominal LSB.
pub(all) struct LoopConfig {
  architecture : String
  bits : Int32
  fs : Double
  shared : Bool
  output : String
  quantized : Bool
  omit : FixedArray[String]
  osr : Int32
  n : Int32
  win : String
  warm : Int32
  bin : Int32
  level : Double
  seed : Int32
  gain : Double
  leak : Double
  alpha : Double
  ciGain : Double
  noise : Double
  sampleNoise : Double
  jitter : Double
  resNoise : Double
  limit : Double
  thermal : Bool
  temperature : Double
  cs : Double
  design : Design
}

///|
pub fn defaults() -> LoopConfig {
  {
    architecture: "EF2",
    bits: 8,
    fs: 16.0e6,
    shared: false,
    output: "nominal",
    quantized: false,
    omit: [],
    osr: 16,
    n: 16384,
    win: "Hann",
    warm: 512,
    bin: 0,
    level: -3.0,
    seed: 2099,
    gain: 1.0,
    leak: 0.01,
    alpha: 0.8,
    ciGain: 1.0,
    noise: 0.025,
    sampleNoise: 0.0,
    jitter: 0.0,
    resNoise: 0.0,
    limit: 0.0,
    thermal: false,
    temperature: 27.0,
    cs: 1000.0,
    design: preset(2).unwrap(),
  }
}

///|
pub fn LoopConfig::valid(p : LoopConfig) -> Bool {
  fn in_range(x : Double, lo : Double, hi : Double) -> Bool {
    x >= lo && x <= hi
  }
  p.architecture
  is ("SAR"
  | "EF1"
  | "EF2"
  | "EF3"
  | "Passive"
  | "CIFF"
  | "CIFF2"
  | "Hybrid"
  | "Custom") &&
  p.output is ("nominal" | "calibrated" | "physical") &&
  (p.shared || (p.output == "nominal" && !p.quantized)) &&
  in_range(p.fs, 1000.0, 1.0e11) &&
  p.bits >= 4 &&
  p.bits <= 14 &&
  p.n is (4096 | 8192 | 16384 | 32768 | 65536) &&
  @dsp.window_coefficients(p.win).length() > 0 &&
  p.osr is (2 | 4 | 8 | 16 | 32 | 64 | 128) &&
  p.warm >= 0 &&
  p.warm <= 65536 &&
  p.bin >= 0 &&
  p.bin < p.n / (2 * p.osr) &&
  (p.bin == 0 || p.bin % 2 == 1) &&
  in_range(p.level, -100.0, 3.0) &&
  p.seed >= 1 &&
  p.seed <= 100000000 &&
  in_range(p.gain, 0.0, 2.0) &&
  in_range(p.leak, 0.0, 1.0) &&
  in_range(p.alpha, 0.0, 1.0) &&
  in_range(p.ciGain, 0.0, 2.0) &&
  in_range(p.noise, 0.0, 20.0) &&
  in_range(p.sampleNoise, 0.0, 20.0) &&
  in_range(p.resNoise, 0.0, 20.0) &&
  in_range(p.jitter, 0.0, 1.0e6) &&
  in_range(p.limit, 0.0, 1.0e5) &&
  in_range(p.temperature, -273.15, 1000.0) &&
  in_range(p.cs, 0.01, 1.0e9) &&
  valid_omissions(p.omit) &&
  p.design.valid()
}

///|
/// Select an odd fundamental close to 36 percent of the band while keeping
/// complete H2/H3 masks and at least three independent noise bins.
pub fn loop_bin(p : LoopConfig) -> Int32 {
  if p.bin != 0 {
    return p.bin
  }
  if p.osr <= 0 {
    return 0
  }
  let last = p.n / (2 * p.osr)
  let w = if p.win == "Rectangular" {
    0
  } else {
    @dsp.window_coefficients(p.win).length()
  }
  let goal = 2 * (0.36 * last.to_double() / 2.0).floor().to_int() + 1
  for k = Int32::max(2 * w + 1, goal); k + w <= last; k = k + 2 {
    if 2 * k - w > last {
      return k
    }
    if 2 * k + w <= last && 3 * k - w > last && last >= 2 * (2 * w + 1) + 3 {
      return k
    }
  }
  last / 2 + 1
}

///|
fn factor(g : Double, order : Int32) -> FixedArray[Double] {
  match order {
    3 => [1.0, -3.0 * g, 3.0 * g * g, -g * g * g]
    2 => [1.0, -2.0 * g, g * g]
    1 => [1.0, -g]
    _ => [1.0]
  }
}

///|
pub(all) struct Transfer {
  a : Double
  ef_num : FixedArray[Double]
  ef_den : FixedArray[Double]
  numerator : FixedArray[Double]
  denominator : FixedArray[Double]
  ciOrder : Int32
  ciGain : Double
  poles : Double
}

///|
/// For d=z^-1, u=x+F_EF and v=u+F_CIFF. With q=yDAC-v the stored
/// residue is -q/(1+C); the overall NTF is (1-H_EF)/(1+C).
pub fn transfer(p : LoopConfig) -> Transfer {
  let a = 1.0 - p.leak
  let arch = p.architecture
  let ci_order = match arch {
    "CIFF2" => 2
    "CIFF" | "Hybrid" => 1
    _ => 0
  }
  let ci_gain = if arch == "Hybrid" { p.ciGain } else { p.gain }
  let g = p.gain * a * (if arch == "Passive" { p.alpha } else { 1.0 })
  let order = match arch {
    "EF3" => 3
    "EF2" => 2
    "EF1" | "Passive" | "Hybrid" => 1
    _ => 0
  }
  let b = if arch == "Custom" {
    polynomial(p.design.zeros)
  } else {
    factor(g, order)
  }
  let den = if arch == "Custom" { polynomial(p.design.poles) } else { [1.0] }
  let numerator = if ci_order == 0 {
    b
  } else if arch == "Hybrid" {
    [1.0, -g - a, g * a]
  } else {
    factor(a, ci_order)
  }
  let denominator = if ci_order == 0 {
    den
  } else {
    factor(a - ci_gain, ci_order)
  }
  let mut poles = if ci_order > 0 { (a - ci_gain).abs() } else { 0.0 }
  if arch == "Custom" {
    for v in p.design.poles {
      poles = Double::max(poles, @math.hypot(v.re, v.im))
    }
  }
  {
    a,
    ef_num: b,
    ef_den: den,
    numerator,
    denominator,
    ciOrder: ci_order,
    ciGain: ci_gain,
    poles,
  }
}

///|
fn mag2(coeff : FixedArray[Double], x : Double, z : Double) -> Double {
  let mut re = 0.0
  let mut im = 0.0
  for j = coeff.length() - 1; j >= 0; j = j - 1 {
    let prev = re
    re = re * x - im * z + coeff[j]
    im = prev * z + im * x
  }
  re * re + im * im
}

///|
pub fn loop_power(
  num : FixedArray[Double],
  den : FixedArray[Double],
  f : Double,
) -> Double {
  let w = 2.0 * @math.PI * f
  let x = @math.cos(w)
  let z = -@math.sin(w)
  mag2(num, x, z) / Double::max(1.0e-32, mag2(den, x, z))
}

///|
pub(all) struct Theory {
  t : Transfer
  peak : Double
  expected : FixedArray[Double]
  noise : Double
  sqnr : Double
}

///|
pub fn theory(p : LoopConfig, bits : Int32, enbw : Double) -> Theory? {
  if p.n < 2 || p.n > 65536 || p.osr < 1 || bits < 1 || bits > 32 {
    return None
  }
  let t = transfer(p)
  let osr = p.osr.to_double()
  let mut energy = 0.0
  let mut peak = 0.0
  for k in 0..<4097 {
    peak = Double::max(
      peak,
      loop_power(t.numerator, t.denominator, k.to_double() / 8192.0),
    )
    if k < 4096 {
      energy = energy +
        loop_power(
          t.numerator,
          t.denominator,
          (k.to_double() + 0.5) / (8192.0 * osr),
        )
    }
  }
  let lsb = 2.0 / @math.pow(2.0, bits.to_double())
  let variance = energy / (12.0 * osr * 4096.0)
  let expected = @dsp.zeroes(p.n / 2 + 1)
  expected[0] = -300.0
  for k in 1..<expected.length() {
    let scale = if k * 2 == p.n { 2.0 } else { 4.0 }
    expected[k] = @dsp.power_db(
      loop_power(t.numerator, t.denominator, k.to_double() / p.n.to_double()) *
      scale *
      lsb *
      lsb *
      enbw /
      (12.0 * p.n.to_double()),
    )
  }
  Some({
    t,
    peak: peak.sqrt(),
    expected,
    noise: variance.sqrt(),
    sqnr: p.level + @dsp.power_db(0.5 / (variance * lsb * lsb)),
  })
}
