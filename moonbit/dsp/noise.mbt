///|
pub(all) struct Trend {
  slope : Double
  fit : Double
  groups : Int32
}

///|
/// Estimate dB/decade from the median of unmasked bins in each octave-like
/// band. A strong narrow tone must not dominate the wideband trend.
pub fn noise_trend(
  spectrum : FixedArray[Double],
  mask : FixedArray[Int32],
  df : Double,
  first : Int32,
  stop : Int32,
  max_per_band : Double,
) -> Trend {
  let nan = @double.not_a_number
  if first <= 0 ||
    first >= stop ||
    stop > spectrum.length() ||
    stop > mask.length() ||
    max_per_band < 1.0 ||
    df <= 0.0 {
    return { slope: nan, fit: nan, groups: 0, }
  }
  let xs : Array[Double] = []
  let ys : Array[Double] = []
  let begin = first.to_double()
  let extent = stop.to_double() / begin
  fn boundary(k : Int32) -> Int32 {
    Int32::min(
      stop,
      (begin * @math.pow(extent, k.to_double() / 8.0)).floor().to_int(),
    )
  }
  let mut xm = 0.0
  let mut ym = 0.0
  for j in 0..<8 {
    let l = boundary(j)
    let r = boundary(j + 1)
    let vals : Array[Double] = []
    let step = Int32::max(
      1,
      ((r - l).to_double() / max_per_band).ceil().to_int(),
    )
    for k = l; k < r; k = k + step {
      if mask[k] == 0 && spectrum[k] > -250.0 {
        vals.push(spectrum[k])
      }
    }
    if vals.length() >= 5 {
      vals.sort()
      let x = @math.log10((l.to_double() * r.to_double()).sqrt() * df)
      let y = vals[vals.length() / 2]
      xs.push(x)
      ys.push(y)
      xm = xm + x
      ym = ym + y
    }
  }
  let n = xs.length()
  if n < 5 {
    return { slope: nan, fit: nan, groups: n, }
  }
  xm = xm / n.to_double()
  ym = ym / n.to_double()
  let mut xy = 0.0
  let mut xx = 0.0
  for i in 0..<n {
    let dx = xs[i] - xm
    xy = xy + dx * ys[i]
    xx = xx + dx * dx
  }
  let slope = xy / xx
  let mut residual = 0.0
  let mut total = 0.0
  for i in 0..<n {
    let dy = ys[i] - ym
    let e = dy - slope * (xs[i] - xm)
    residual = residual + e * e
    total = total + dy * dy
  }
  { slope, fit: 1.0 - residual / total, groups: n, }
}

///|
pub(all) struct Spur {
  bin : Int32
  db : Double
  dbc : Double
  freq : Double
  order : Int32
}

///|
priv struct Candidate {
  bin : Int32
  power : Double
}

///|
/// Rank integrated local maxima outside F1. Suppress weaker candidates
/// whose integration masks would count the same energy twice.
fn rank_spurs(
  power : FixedArray[Double],
  bins : FixedArray[Int32],
  p : SpectrumConfig,
  measured : Integration,
) -> (FixedArray[Spur], Double) {
  let candidates : Array[Candidate] = []
  let start = p.guard_bins + 1
  let last = last_bin(p)
  let df = p.fs / p.n.to_double()
  if measured.reason != "" {
    return ([], 0.0)
  }
  for i in start..<(last + 1) {
    if bins[i] == 1 || power[i] < 1.0e-28 {
      continue
    }
    if i > start && bins[i - 1] != 1 && power[i - 1] > power[i] {
      continue
    }
    if i < last && bins[i + 1] != 1 && power[i + 1] >= power[i] {
      continue
    }
    let mut val = 0.0
    for k = Int32::max(start, i - p.radius)
        k <= Int32::min(last, i + p.radius)
        k = k + 1 {
      if bins[k] != 1 {
        val = val + power[k]
      }
    }
    if candidates.length() == 10 && candidates[9].power >= val {
      continue
    }
    let mut skip = false
    for c in candidates {
      if (c.bin - i).abs() <= 2 * p.radius {
        skip = c.power >= val
        break
      }
    }
    if skip {
      continue
    }
    let mut pos = 0
    for j = candidates.length() - 1; j >= 0; j = j - 1 {
      let c = candidates[j]
      if (c.bin - i).abs() <= 2 * p.radius {
        ignore(candidates.remove(j))
      } else if c.power >= val {
        pos = pos + 1
      }
    }
    candidates.insert(pos, { bin: i, power: val, })
    if candidates.length() > 10 {
      ignore(candidates.pop())
    }
  }
  let result : FixedArray[Spur] = FixedArray::makei(candidates.length(), fn(i) {
    let c = candidates[i]
    let db = power_db(c.power)
    let order = bins[c.bin]
    let valid = if order > 0 {
      let t = measured.tones[order - 1]
      !t.empty && !t.overlap && !t.edge
    } else {
      false
    }
    {
      bin: c.bin,
      db,
      dbc: db - power_db(measured.signal),
      freq: c.bin.to_double() * df,
      order: if valid {
        order
      } else {
        0
      },
    }
  })
  (result, if candidates.length() > 0 { candidates[0].power } else { 0.0 })
}
