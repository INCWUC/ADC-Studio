///|
/// A deterministic sweep point holds the entire configuration. A failed
/// point can be inspected, exported and retried without a hidden cursor.
pub(all) struct ScanPoint {
  name : String
  p : LoopConfig
}

///|
pub fn gains() -> FixedArray[Double] {
  FixedArray::makei(11, fn(i) { (60 + 4 * i).to_double() / 100.0 })
}

///|
pub fn leaks() -> FixedArray[Double] {
  FixedArray::makei(9, fn(i) { (8 - i).to_double() / 40.0 })
}

///|
pub fn architecture_names() -> FixedArray[String] {
  ["SAR", "EF1", "EF2", "EF3", "CIFF", "CIFF2", "Hybrid", "Passive", "Custom"]
}

///|
pub fn architecture_label(s : String) -> String {
  match s {
    "SAR" => "普通 SAR"
    "EF1" => "一阶 EF"
    "EF2" => "二阶 EF"
    "EF3" => "三阶 EF"
    "CIFF" => "一阶 CIFF"
    "CIFF2" => "二阶 CIFF"
    "Hybrid" => "混合 EF + CIFF"
    "Passive" => "无源共享 · 一阶 EF"
    "Custom" => "自定义 NTF · EF"
    _ => s
  }
}

///|
pub fn omission_names() -> FixedArray[String] {
  ["sigma", "trim", "par", "offset", "tau"]
}

///|
pub fn omission_label(k : String) -> String {
  match k {
    "sigma" => "随机失配"
    "trim" => "系统偏差"
    "par" => "节点寄生"
    "offset" => "比较失调"
    "tau" => "建立误差"
    _ => k
  }
}

///|
pub fn valid_omissions(keys : FixedArray[String]) -> Bool {
  let options = omission_names()
  if keys.length() > options.length() {
    return false
  }
  for i in 0..<keys.length() {
    if !options.iter().any(fn(k) { k == keys[i] }) {
      return false
    }
    for j in 0..<i {
      if keys[j] == keys[i] {
        return false
      }
    }
  }
  true
}

///|
pub fn scan_points(
  p : LoopConfig,
  mode : String,
  format : (Double) -> String,
) -> FixedArray[ScanPoint] {
  let result : Array[ScanPoint] = []
  fn add(name : String, config : LoopConfig) -> Unit {
    result.push({ name, p: config, })
  }
  match mode {
    "grid" =>
      for leak in leaks() {
        for gain in gains() {
          add(format(gain) + " / " + format(leak), { ..p, gain, leak, })
        }
      }
    "architecture" =>
      for architecture in architecture_names() {
        add(architecture_label(architecture), { ..p, architecture, })
      }
    "osr" =>
      for osr in [2, 4, 8, 16, 32, 64, 128] {
        add(osr.to_string() + "×", { ..p, osr, bin: 0, })
      }
    "repeat" =>
      for i in 0..<32 {
        let seed = (p.seed - 1 + i) % 100000000 + 1
        add("种子 " + seed.to_string(), { ..p, seed, })
      }
    "ablation" => {
      add("当前设置", p)
      add("关闭比较噪声", { ..p, noise: 0.0, })
      add("关闭采样噪声", { ..p, sampleNoise: 0.0, thermal: false, })
      add("关闭时钟抖动", { ..p, jitter: 0.0, })
      add("关闭残差噪声", { ..p, resNoise: 0.0, })
      add("关闭泄漏", { ..p, leak: 0.0, })
      add("关闭限幅", { ..p, limit: 0.0, })
      if p.shared {
        for k in omission_names() {
          if p.omit.iter().any(fn(item) { item == k }) {
            continue
          }
          let omit = FixedArray::makei(p.omit.length() + 1, fn(i) {
            if i == p.omit.length() {
              k
            } else {
              p.omit[i]
            }
          })
          add("关闭" + omission_label(k), { ..p, omit, })
        }
      }
    }
    "level" =>
      for
        level in [
          -60.0, -48.0, -36.0, -24.0, -18.0, -12.0, -9.0, -6.0, -4.0, -3.0, -2.0,
          -1.0, -0.5, -0.25, 0.0, 0.5,
        ] {
        add(format(level) + " dBFS", { ..p, level, })
      }
    "gain" =>
      for i in 0..<17 {
        let gain = (60 + i * 5).to_double() / 100.0
        add("G = " + format(gain), { ..p, gain, })
      }
    _ => ()
  }
  FixedArray::from_array(result[:])
}

///|
/// A shared physical array can be tested with one or more nonidealities
/// disabled. Build an independent configuration: the SAR lab keeps the
/// original trim, weights and last calibrated coefficients.
pub fn array_config(p : LoopConfig, shared : @sar.Config) -> @sar.Config {
  if !p.shared {
    let base = @sar.default_config().with_weights(
      p.bits,
      @sar.weights(p.bits, 0),
    )
    return { ..base, sigma: 0.0, tau: 0.0, fs: p.fs / 1.0e6, }
  }
  let mut c = shared
  for k in p.omit {
    c = match k {
      "par" => { ..c, top: 0.0, bridgePar: 0.0, }
      "trim" => { ..c, trim: FixedArray::make(c.weights.length(), 0.0), }
      "sigma" => { ..c, sigma: 0.0, }
      "offset" => { ..c, offset: 0.0, }
      "tau" => { ..c, tau: 0.0, }
      _ => c
    }
  }
  c
}

///|
pub fn nearest_bin(x : Double, n : Int32, osr : Int32) -> Int32 {
  if !x.is_finite() || osr <= 0 || n <= 0 || osr > n / 2 {
    return 0
  }
  let upper = n / (2 * osr) - 1
  if upper < 1 {
    return 0
  }
  let input = Double::min(upper.to_double(), Double::max(1.0, x))
  Int32::min(upper, 2 * (input / 2.0).floor().to_int() + 1)
}

///|
pub fn baseline(p : LoopConfig, kind : String) -> LoopConfig? {
  match kind {
    "source" => None
    "quiet" => Some(p.quiet())
    "nominal" => Some({ ..p, output: "nominal", })
    _ => Some({ ..p, architecture: "SAR", })
  }
}

///|
/// Data points from a captured run can only be compared on a common grid.
/// Return a diagnostic before attempting the independent reference FFT.
pub fn alignment_issue(
  fs : Double,
  reference : Double,
  available : Int32,
  start : Int32,
  n : Int32,
  times : FixedArray[Double],
) -> String {
  if !fs.is_finite() ||
    !reference.is_finite() ||
    fs <= 0.0 ||
    reference <= 0.0 ||
    (fs / reference - 1.0).abs() > 1.0e-7 {
    return "采样频率不一致。请将设计采样率调到当前码流的采样率。"
  }
  if start < 0 || start > available || n < 0 || available - start < n {
    return "当前码流剩余样本不足。请降低分析点数或调整 FFT 起始点。"
  }
  if times.length() > 0 {
    let reason = "当前码流未等间隔取样，请按固定采样率重新取样。"
    if times.length() < start + n {
      return reason
    }
    for i in (start + 1)..<(start + n) {
      let dt = times[i] - times[i - 1]
      if !dt.is_finite() || (dt * fs - 1.0).abs() > 0.005 {
        return reason
      }
    }
  }
  ""
}

///|
pub(all) struct TrialResult {
  bin : Int32
  fin : Double
  sndr : Double
  enob : Double
  sfdr : Double
  peak : Double
  clips : Int32
  limited : Int32
  rail : Int32
  error : String
}

///|
/// Run a single sweep point from circuit assembly to an integrated FFT.
/// The scheduler can cancel between trials. No waveform arrays are retained
/// when only a row of metrics is requested.
pub fn measure_point(
  p : LoopConfig,
  shared : @sar.Config,
) -> TrialResult raise LoopError {
  if !p.valid() {
    raise Limit(
      "闭环设计参数无效，请检查位数、OSR、相干频点和噪声设置。",
    )
  }
  let c = array_config(p, shared)
  guard @sar.build(c, c.seed) is Some(a) else {
    raise Limit("SAR 参数超出范围。")
  }
  let run = run_loop(p, a)
  let radius = if p.win == "Rectangular" {
    0
  } else {
    @dsp.window_coefficients(p.win).length()
  }
  let config : @dsp.SpectrumConfig = {
    fs: c.fs * 1.0e6,
    n: p.n,
    window: p.win,
    osr: p.osr.to_double(),
    orders: 5,
    search: Manual(run.fin),
    guard_bins: 0,
    radius,
    frames: 1,
  }
  guard @dsp.analyze(run.samples, config) is Some(metrics) else {
    raise Limit("采样段存在空值或非数值。")
  }
  let error = if metrics.reason != "" {
    metrics.reason
  } else if p.shared && c.time * c.weights.length().to_double() > 1000.0 / c.fs {
    "时序不可行"
  } else if run.clips > 0 || run.limited > 0 || run.rail > 0 {
    "越界或限幅"
  } else if !metrics.sndr.is_finite() {
    "无法分辨"
  } else {
    ""
  }
  {
    bin: run.bin,
    fin: run.fin,
    sndr: metrics.sndr,
    enob: metrics.enob,
    sfdr: metrics.sfdr,
    peak: run.peak,
    clips: run.clips,
    limited: run.limited,
    rail: run.rail,
    error,
  }
}

///|
/// A waveform carries a bit width only when its digital output can be
/// interpreted as discrete codes. Fractional calibrated values and physical
/// DAC levels must not be treated as raw integers in a later histogram.
pub fn LoopConfig::output_bits(p : LoopConfig, c : @sar.Config) -> Int32? {
  if p.quantized ||
    (
      p.output == "nominal" &&
      c.weights.iter().all(fn(w) { w.is_finite() && w.floor() == w })
    ) {
    Some(c.bits)
  } else {
    None
  }
}

///|
/// Compare the independently measured in-band peak with the trial stimulus.
/// A tolerance expressed as a fraction of a bin tracks the FFT length.
pub fn carrier_matches(observed : Double, target : Double, df : Double) -> Bool {
  observed.is_finite() &&
  target.is_finite() &&
  df.is_finite() &&
  df > 0.0 &&
  (observed - target).abs() <= 0.45 * df
}
