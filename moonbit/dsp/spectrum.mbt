///|
pub(all) struct Segment {
  index : Int32
  start : Int32
  dc : Double
  clip : Int32
  peak : Int32
  freq : Double
  level : Double
  sndr : Double
  reason : String
}

///|
pub(all) struct Spectrum {
  power : FixedArray[Double]
  spectrum : FixedArray[Double]
  segments : FixedArray[Segment]
  spurs : FixedArray[Spur]
  tones : FixedArray[Tone]
  density : Double
  noise_db : Double
  integrated_rms : Double
  global_peak : Int32
  enob : Double
  sndr : Double
  snr : Double
  sfdr : Double
  thd : Double
  floor : Double
  enbw : Double
  df : Double
  last : Int32
  half : Int32
  peak : Int32
  dc : Double
  min : Double
  max : Double
  clip : Int32
  leakage : Bool
  drift : Double
  trend : Trend
  slope_lo : Double
  slope_hi : Double
  offset_bins : Double
  reason : String
}

///|
fn mean_power(
  x : FixedArray[Double],
  dc : Double,
  start : Int32,
  end_index : Int32,
) -> Double {
  let mut sum = 0.0
  for i in start..<end_index {
    let v = x[i] - dc
    sum = sum + v * v
  }
  sum / (end_index - start).to_double()
}

///|
/// Analyse exactly n*frames samples. Shape/configuration errors and nonfinite
/// inputs return None. Unresolvable measurements retain their diagnostic
/// reason, harmonic masks and spectrum, with NaN in the affected metrics.
pub fn analyze(x : FixedArray[Double], p : SpectrumConfig) -> Spectrum? {
  if !p.valid() || x.length() != p.n * p.frames {
    return None
  }
  guard Averager::new(p.n, p.frames, p.window) is Some(acc) else { return None }
  let n = p.n
  let half = n / 2
  let last = last_bin(p)
  let df = p.fs / n.to_double()
  let bins = FixedArray::make(half + 1, 0)
  let segments : Array[Segment] = []
  let mut dc = 0.0
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  let mut clip = 0
  let nan = @double.not_a_number
  for j in 0..<p.frames {
    let start = j * n
    guard acc.push(x, start) is Some(sample) else { return None }
    dc = dc + sample.sum
    clip = clip + sample.clipped
    low = Double::min(low, sample.low)
    high = Double::max(high, sample.high)
    if p.frames > 1 {
      let r = integrate(acc.re, p, sample.low, sample.high, bins)
      segments.push({
        index: j,
        start,
        dc: sample.sum / n.to_double(),
        clip: sample.clipped,
        peak: r.peak,
        freq: if r.reason != "" {
          nan
        } else {
          r.tones[0].freq
        },
        level: if r.reason != "" {
          nan
        } else {
          r.tones[0].db
        },
        sndr: r.sndr,
        reason: if r.reason == "" && !r.sndr.is_finite() {
          "无可分辨噪声或失真"
        } else {
          r.reason
        },
      })
    }
  }
  dc = dc / x.length().to_double()
  let power = acc.power
  let enbw = acc.window.enbw
  let spectrum = zeroes(half + 1)
  for k in 0..<(half + 1) {
    spectrum[k] = power_db(power[k] * enbw)
  }
  let m = integrate(power, p, low, high, bins)
  let peak = m.peak
  let (spurs, strongest) = rank_spurs(power, bins, p, m)
  let valid = m.reason == ""
  let mut resolved = valid
  for tone in m.tones {
    if (tone.inside && tone.overlap) || tone.edge {
      resolved = false
    }
  }
  let snr = ratio_db(resolved, m.signal, m.noise)
  let sfdr = ratio_db(valid, m.signal, strongest)
  let thd = ratio_db(resolved, m.distortion, m.signal)
  let floor = if resolved && m.noise > 1.0e-28 && m.count > 0 {
    power_db(m.noise * enbw / m.count.to_double())
  } else {
    nan
  }
  let noise_db = if resolved && m.noise > 1.0e-28 {
    power_db(m.noise)
  } else {
    nan
  }
  let integrated_rms = if noise_db.is_finite() {
    (m.noise / 2.0).sqrt()
  } else {
    nan
  }
  let stop = Int32::min(last, n / 8)
  let first = Int32::max(p.guard_bins + 1, Int32::max(4, (stop + 15) / 16))
  let trend = if valid {
    noise_trend(spectrum, bins, df, first, stop, @double.infinity)
  } else {
    { slope: nan, fit: nan, groups: 0, }
  }
  let blocks = x.length() >> 3
  let drift = if peak >= 48 {
    power_db(mean_power(x, dc, 0, blocks)) -
    power_db(mean_power(x, dc, x.length() - blocks, x.length()))
  } else {
    nan
  }
  let leakage = p.window == "Rectangular" &&
    peak < half &&
    Double::max(power[peak + 1], power[peak - 1]) > power[peak] * 1.0e-5
  Some({
    spectrum,
    power,
    segments: FixedArray::from_array(segments[:]),
    spurs,
    tones: m.tones,
    density: floor - power_db(df * enbw),
    noise_db,
    integrated_rms,
    global_peak: m.global_peak,
    enob: (m.sndr - 1.76) / 6.02,
    sndr: m.sndr,
    snr,
    sfdr,
    thd,
    floor,
    enbw,
    df,
    last,
    half,
    peak,
    dc,
    min: low,
    max: high,
    clip,
    leakage,
    drift,
    trend,
    slope_lo: df * first.to_double(),
    slope_hi: df * stop.to_double(),
    offset_bins: m.delta.abs(),
    reason: m.reason,
  })
}
