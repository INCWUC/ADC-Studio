///|
fn spectrum_config(d : @dsp.Draft, parameters : Field) -> @dsp.SpectrumConfig {
  let window = parameters.get("win").string()
  {
    n: d.n.to_int(),
    fs: d.fs,
    osr: d.osr,
    window,
    orders: d.nh.to_int(),
    frames: d.frames.to_int(),
    guard_bins: d.dcBins.to_int(),
    radius: d.radius.to_int(),
    search: match parameters.get("search").string() {
      "manual" => Manual(d.fin)
      "band" => InBand
      _ => Full
    },
  }
}

///|
/// Preserve the source object and the actual sample view in every result.
/// Timestamps are absolute even when the FFT starts in the middle of a file.
pub(all) struct SourceData {
  samples : FixedArray[Double]
  times : FixedArray[Double]?
  bits : Int32?
  params : Field
  capture : CaptureRecord?
}

///|
pub(all) struct FrameResult {
  index : Int32
  start : Int32
  dc : Double
  clip : Int32
  peak : Int32
  freq : Double
  level : Double
  sndr : Double
  reason : String
  time : Double
  endTime : Double
}

///|
fn frame_results(
  rows : FixedArray[@dsp.Segment],
  times : FixedArray[Double],
  p : @dsp.Draft,
) -> FixedArray[FrameResult] {
  FixedArray::makei(rows.length(), fn(i) {
    let row = rows[i]
    let start = p.start.to_int() + row.start
    {
      index: row.index,
      start,
      dc: row.dc,
      clip: row.clip,
      peak: row.peak,
      freq: row.freq,
      level: row.level,
      sndr: row.sndr,
      reason: row.reason,
      time: @report.sample_time(times, start, p.fs),
      endTime: @report.sample_time(times, start + p.n.to_int() - 1, p.fs),
    }
  })
}

///|
extern "js" fn sample_slice(
  data : FixedArray[Double],
  start : Int32,
  n : Int32,
) -> FixedArray[Double] =
  #| (samples,start,n)=>samples.subarray(start,start+n)

///|
extern "js" fn analysis_problem(message : String) -> Review =
  #| message=>{throw new Error(message)}

///|
#export_name("analysisIssue")
pub fn analysis_issue(p : Field, available : Int32) -> String {
  if @dsp.window_coefficients(p.get("win").string()).length() == 0 {
    return "请选择支持的频谱窗。"
  }
  fft_issue(parameter_draft(p), available)
}

///|
#export_name("analyzeRecord")
pub fn analyze_record(source : SourceData, p : Field) -> Review {
  let draft = parameter_draft(p)
  let issue = fft_issue(draft, source.samples.length())
  if issue != "" {
    return analysis_problem(issue)
  }
  let config = spectrum_config(draft, p)
  let x = sample_slice(
    source.samples,
    draft.start.to_int(),
    config.n * config.frames,
  )
  guard @dsp.analyze(x, config) is Some(r) else {
    return analysis_problem("采样段存在空值或非数值。")
  }
  let frames = frame_results(r.segments, source.times.unwrap_or([]), draft)
  let stability = frame_stats(r.segments, r.df)
  let search = match config.search {
    Full => "all"
    InBand => "band"
    Manual(_) => "manual"
  }
  {
    reason: r.reason,
    stability,
    search,
    peak: r.peak,
    globalPeak: r.global_peak,
    df: r.df,
    radius: config.radius,
    dcBins: config.guard_bins,
    clip: r.clip,
    drift: r.drift,
    snr: r.snr,
    sndr: r.sndr,
    dc: r.dc,
    tones: r.tones,
    spurs: r.spurs,
    leakage: r.leakage,
    offsetBins: r.offset_bins,
    last: r.last,
    floor: r.floor,
    enbw: r.enbw,
    slope: r.trend.slope,
    slopeFit: r.trend.fit,
    slopeGroups: r.trend.groups,
    slopeLo: r.slope_lo,
    slopeHi: r.slope_hi,
    spectrum: r.spectrum,
    x,
    p,
    source,
    frames: config.frames,
    segments: frames,
    power: r.power,
    min: r.min,
    max: r.max,
    half: r.half,
    enob: r.enob,
    thd: r.thd,
    sfdr: r.sfdr,
    density: r.density,
    noiseDb: r.noise_db,
    integratedRms: r.integrated_rms,
    signalHz: if r.tones[0].empty {
      @double.not_a_number
    } else {
      r.tones[0].freq
    },
    spurBin: if r.spurs.length() == 0 {
      0
    } else {
      r.spurs[0].bin
    },
  }
}

///|
pub(all) struct Diagnostics {
  basic : FixedArray[String]
  findings : FixedArray[Finding]
  issues : FixedArray[String]
}

///|
#export_name("diagnosticReport")
pub fn diagnostic_report(a : Review, search_name : String) -> Diagnostics {
  let s = a.source
  let rate = @report.captured_rate(
    s.times.unwrap_or([]),
    s.params.get("fs").number(),
  )
  let changed = s.times is Some(_) &&
    (a.p.get("fs").number() / rate - 1.0).abs() > 1.0e-6
  let win = a.p.get("win").string()
  let width = if win == "Rectangular" {
    0
  } else {
    @dsp.window_coefficients(win).length()
  }
  let basic = spectrum_warnings(a, changed, search_name, width)
  let findings : Array[Finding] = []
  if s.capture is Some(c) {
    let clock = if c.settings.sampling == "edge" {
      c.clock.unwrap_or("CLK")
    } else {
      ""
    }
    for row in review_timing(c, clock, rate) {
      findings.push(row)
    }
  }
  for
    row in review_spectrum(
      a,
      a.p.get("n").number().to_int(),
      win,
      s.bits.unwrap_or(0),
    ) {
    findings.push(row)
  }
  let issues = basic.iter().to_array()
  for row in findings {
    if row.level != "info" {
      issues.push(row.title + " · " + row.evidence + " " + row.action)
    }
  }
  {
    basic,
    findings: FixedArray::from_array(findings[:]),
    issues: FixedArray::from_array(issues[:]),
  }
}
