///|
/// Validated waveform references are shared by every trial of the delay
/// sweep. Keep the reference edge and analysis frame fixed across phases.
pub(all) struct DelayInput {
  signals : FixedArray[@wave.Trace]
  clock : @wave.Trace?
  settings : @wave.SamplePlan
  first : Double?
  last : Double?
  origin : Double
  min_period : Double
  start : Int32
  spectrum : @dsp.SpectrumConfig
}

///|
pub(all) struct DelayResult {
  rows : FixedArray[DelayRow]
  window : Plateau?
}

///|
fn failed_delay(issue : String) -> Trial {
  let missing = @double.not_a_number
  {
    samples: [],
    sndr: missing,
    enob: missing,
    sfdr: missing,
    peak: -1,
    near: -1,
    transitions: -1,
    clip: 0,
    deltaPct: 0,
    warning: "",
    reason: issue,
  }
}

///|
#cfg(target="js")
extern "js" fn segment_data(
  data : FixedArray[Double],
  start : Int32,
  end : Int32,
) -> FixedArray[Double] =
  #| (data,start,end)=>data.subarray?data.subarray(start,end):data.slice(start,end)

///|
#cfg(not(target="js"))
fn segment_data(
  data : FixedArray[Double],
  start : Int32,
  end : Int32,
) -> FixedArray[Double] {
  FixedArray::from_array(data[start:end])
}

///|
/// Resolve the selected signals once, outside this routine. At each phase,
/// retain only the samples needed to compare two adjacent conversions.
/// Transition counts use the complete analog bit lines so a short pulse
/// that returns to the same code still splits a candidate plateau.
pub fn DelayInput::run(
  self : DelayInput,
  scan : Scan,
  progress : (Int32) -> Unit,
  describe : (@wave.CaptureError) -> String,
  warnings : (FixedArray[@dsp.Segment], Double) -> String,
) -> Result[DelayResult, String] {
  let p = self.settings
  if p.sampling == "rows" {
    return Err(
      "逐行数据没有可扫描的时间偏移，请选择固定采样率或时钟边沿。",
    )
  }
  let count = delay_count(scan)
  if count == 0 {
    return Err(
      "请设置正步长、3 至 201 个扫描点和 0 至 10 dB 容差。",
    )
  }
  let period = self.min_period /
    (if p.sampling == "edge" { p.stride.to_double() } else { 1.0 })
  if !period.is_finite() ||
    period <= 0.0 ||
    scan.start <= -period ||
    (p.sampling == "grid" && scan.start < 0.0) ||
    scan.end >= period {
    return Err(
      "扫描范围需在一个触发周期内，固定取样不允许负延时。",
    )
  }
  let config = self.spectrum
  if !config.valid() || self.start < 0 {
    return Err("请检查 FFT 设置。")
  }
  let n = config.n * config.frames
  let digital = !(p.mode is ("volt" | "diff"))
  let hits = FixedArray::make(count, 0U)
  let mut counted = false
  fn trial(i : Int32, phase : Double) -> Trial {
    let setup = { ..p, phaseSec: phase, }
    let data = @wave.capture(
      self.signals,
      self.clock,
      setup,
      self.first,
      self.last,
    ) catch {
      e => return failed_delay(describe(e))
    }
    let timing = data.timing
    let available = timing.times.length()
    if available < config.n {
      return failed_delay(
        "起始点之后的数据不足，请减少 FFT 点数或调整起始点",
      )
    }
    if !compatible_rate(timing.fs, config.fs) {
      return failed_delay(
        "取样率与 FFT 标尺不符，请先恢复实际采样率。",
      )
    }
    if self.start > available - n {
      return failed_delay(
        if config.frames > 1 {
          "该点数和平均段数需要 " +
          n.to_string() +
          " 点，请减小点数或平均段数"
        } else {
          "起始点之后的数据不足，请减少 FFT 点数或调整起始点"
        },
      )
    }
    if (timing.times[0] - phase - self.origin).abs() > period * 1.0e-5 {
      return failed_delay("起始边沿变化，请调整时间范围。")
    }
    let values = data.values
    let samples = segment_data(values.samples, self.start, self.start + n)
    guard @dsp.analyze(samples, config) is Some(a) else {
      return failed_delay("采样段存在空值或非数值。")
    }
    if digital && !counted {
      let edges = segment_data(timing.times, self.start, self.start + n)
      for signal in self.signals {
        @wave.count_transitions(
          signal,
          setup,
          edges,
          scan.start,
          scan.step,
          hits,
        )
      }
      counted = true
    }
    {
      samples,
      sndr: a.sndr,
      enob: a.enob,
      sfdr: a.sfdr,
      peak: a.peak,
      near: values.near,
      transitions: if digital {
        hits[i].reinterpret_as_int()
      } else {
        -1
      },
      clip: a.clip,
      deltaPct: timing.deltaPct,
      warning: warnings(a.segments, a.df),
      reason: a.reason,
    }
  }
  let rows = sweep(scan, digital, trial, progress)
  Ok({ rows, window: plateau(rows, scan.tolerance, digital), })
}

///|
/// The raw file and a stored FFT plan must agree within one part per
/// million before sharing bin positions, bandwidth or a delay comparison.
pub fn compatible_rate(observed : Double, reference : Double) -> Bool {
  observed.is_finite() &&
  reference.is_finite() &&
  observed > 0.0 &&
  reference > 0.0 &&
  (observed / reference - 1.0).abs() <= 1.0e-6
}
