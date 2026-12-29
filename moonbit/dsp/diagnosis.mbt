///|
/// Range of valid, independently analysed frames. A single valid frame
/// has no measurable spread. Keep the first worst frame in case of ties.
pub(all) struct Stability {
  incomplete : Int32
  level : Double
  sndr : Double
  freq : Double
  worst : Int32?
}

///|
pub fn stability(rows : FixedArray[Segment], df : Double) -> Stability {
  let mut good = 0
  let mut worst = None
  let mut fmin = @double.infinity
  let mut fmax = @double.neg_infinity
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  let mut floor = @double.infinity
  let mut peak = @double.neg_infinity
  for item in rows {
    if item.reason != "" || !item.sndr.is_finite() {
      continue
    }
    good += 1
    fmin = Double::min(fmin, item.freq)
    fmax = Double::max(fmax, item.freq)
    low = Double::min(low, item.level)
    high = Double::max(high, item.level)
    if item.sndr < floor {
      floor = item.sndr
      worst = Some(item.index)
    }
    peak = Double::max(peak, item.sndr)
  }
  let nan = @double.not_a_number
  {
    incomplete: rows.length() - good,
    level: if good > 1 {
      high - low
    } else {
      nan
    },
    sndr: if good > 1 {
      peak - floor
    } else {
      nan
    },
    freq: if good > 1 && df > 0.0 {
      (fmax - fmin) / df
    } else {
      nan
    },
    worst,
  }
}

///|
pub(all) struct RailRuns {
  hits : Int32
  longest : Int32
  suspect : Bool
}

///|
/// Adjacent samples at opposite rails are two runs, never one long run.
pub fn rail_runs(samples : FixedArray[Double], bits : Int32) -> RailRuns {
  if bits < 1 || bits > 32 || samples.length() == 0 {
    return { hits: 0, longest: 0, suspect: false, }
  }
  let top = @math.pow(2.0, bits.to_double()) - 1.0
  let mut hits = 0
  let mut run = 0
  let mut longest = 0
  let mut previous = 0.0
  for sample in samples {
    let v = offset_code(sample, bits)
    if v == 0.0 || v == top {
      hits += 1
      run = if previous == v { run + 1 } else { 1 }
      longest = Int32::max(longest, run)
    } else {
      run = 0
    }
    previous = v
  }
  {
    hits,
    longest,
    suspect: longest >= 3 &&
    hits.to_double() / samples.length().to_double() >= 0.005,
  }
}

///|
pub(all) struct Peaks {
  second : Bool
  third : Bool
  compare_third : Bool
  nonharmonic : Bool
}

///|
/// The floor is per bin; enlarge it for the size of an integration mask
/// and the window's equivalent noise bandwidth before flagging harmonics.
pub fn peak_checks(
  tones : FixedArray[Tone],
  spurs : FixedArray[Spur],
  radius : Int32,
  last : Int32,
  floor : Double,
  enbw : Double,
  df : Double,
) -> Peaks {
  fn resolved(i : Int32) -> Bool {
    if i >= tones.length() {
      return false
    }
    let t = tones[i]
    t.inside && !t.overlap && t.bin + radius <= last && t.dbc.is_finite()
  }
  let bins = (2 * radius + 1).to_double()
  let limit = floor + 10.0 * @math.log10(bins / enbw) + 10.0
  fn isolated(i : Int32) -> Bool {
    resolved(i) &&
    tones[i].db > -250.0 &&
    floor.is_finite() &&
    tones[i].db > limit
  }
  let compare_third = resolved(2)
  let second = isolated(1) &&
    tones[1].dbc > -75.0 &&
    (!compare_third || tones[1].dbc > tones[2].dbc + 3.0)
  let third = isolated(2) && tones[2].dbc > -70.0
  let nonharmonic = if spurs.length() > 0 && tones.length() > 0 {
    let s = spurs[0]
    s.order == 0 &&
    s.dbc > -75.0 &&
    (s.freq - tones[0].freq).abs() > bins * df &&
    floor.is_finite() &&
    s.db > floor + 16.0
  } else {
    false
  }
  { second, third, compare_third, nonharmonic, }
}

///|
pub(all) struct ShapeEvidence {
  trend : Trend
  lo : Double
  hi : Double
  wide : Bool
}

///|
/// Only describe an upward slope measured over at least one decade.
/// If the integrated band is too narrow, perform a separate wider fit
/// without feeding any of its bins into the in-band power budget.
pub fn shape_evidence(
  spectrum : FixedArray[Double],
  tones : FixedArray[Tone],
  n : Int32,
  guard_bins : Int32,
  radius : Int32,
  df : Double,
  band : Trend,
  low : Double,
  high : Double,
  unreliable : Bool,
) -> ShapeEvidence? {
  if unreliable || tones.iter().any(fn(t) { (t.inside && t.overlap) || t.edge }) {
    return None
  }
  fn supported(t : Trend, lo : Double, hi : Double) -> Bool {
    t.groups >= 6 &&
    t.slope >= 12.0 &&
    t.fit >= 0.8 &&
    lo > 0.0 &&
    hi / lo >= 10.0
  }
  if supported(band, low, high) {
    return Some({ trend: band, lo: low, hi: high, wide: false, })
  }
  if n < 512 || n > 1048576 || spectrum.length() < n / 2 + 1 || radius < 0 {
    return None
  }
  let lo = Int32::max(guard_bins + 1, (n + 31) / 32)
  let hi = n * 3 / 8
  if lo > hi || lo < 1 {
    return None
  }
  let mask = FixedArray::make(hi + 1, 0)
  for t in tones {
    let start = Int32::max(0, t.bin - radius)
    let end = Int32::min(hi + 1, t.bin + radius + 1)
    for k in start..<end {
      mask[k] = 1
    }
  }
  let trend = noise_trend(spectrum, mask, df, lo, hi, 2048.0)
  let a = lo.to_double() * df
  let b = hi.to_double() * df
  if supported(trend, a, b) {
    Some({ trend, lo: a, hi: b, wide: true, })
  } else {
    None
  }
}
