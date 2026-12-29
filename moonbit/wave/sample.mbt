///|
/// Return the held or interpolated value at a monotonically increasing
/// sequence of requested instants. The cursor consumes duplicate times
/// from left to right, selecting the last value at an exact edge.
priv struct Cursor {
  wave : Trace
  mut pos : Int32
  mut gap : Double
}

///|
fn cursor(wave : Trace, t : Double) -> Cursor {
  {
    wave,
    pos: Int32::max(0, lower(wave.t, t / wave.scale, false) - 1),
    gap: 0.0,
  }
}

///|
fn Cursor::read(
  self : Cursor,
  time : Double,
  tolerance : Double,
) -> Double raise SampleError {
  let w = self.wave
  let t = w.t
  let x = time / w.scale
  let tol = tolerance / w.scale
  if t.length() == 0 ||
    time < t[0] * w.scale - tolerance ||
    time > t[t.length() - 1] * w.scale + tolerance {
    raise InvalidTrace(w.name + " 的采样时刻超出有效时间范围。")
  }
  let mut j = self.pos
  while j + 1 < t.length() && t[j + 1] <= x + tol {
    j = j + 1
  }
  self.pos = j
  if j == t.length() - 1 || (x - t[j]).abs() <= tol || w.hold {
    return w.v[j]
  }
  let d = t[j + 1] - t[j]
  self.gap = Double::max(self.gap, d * w.scale)
  let f = (x - t[j]) / d
  w.v[j] + f * (w.v[j + 1] - w.v[j])
}

///|
pub(all) struct Acquisition {
  samples : FixedArray[Double]
  firstRaw : Double
  minimum : Double
  maximum : Double
  dc : Double
  clip : Int32
  maxGap : Double
  near : Int32
  firstClip : Int32
  firstNear : Int32
  maxGapAt : Int32
}

///|
/// Turn analog, differential, packed and parallel outputs into a signed
/// normalized stream. The input bit order is most significant first.
pub fn acquire(
  waves : FixedArray[Trace],
  p : SamplePlan,
  when : Timeline,
  tol : Double,
) -> Acquisition raise SampleError {
  let times = when.times
  let n = times.length()
  let digital = p.mode != "volt" && p.mode != "diff"
  if n == 0 || n > 2097152 || p.bits < 1 || p.bits > 24 || when.row0 < 0 {
    raise InvalidTrace("位宽或样本数量无效。")
  }
  let channels = if p.mode == "bits" {
    p.bits
  } else if p.mode == "diff" {
    2
  } else {
    1
  }
  if channels != waves.length() {
    raise InvalidTrace(
      "没有足够的位信号，请检查位宽和每一位的信号映射。",
    )
  }
  for w in waves {
    if (p.sampling == "rows" && when.row0 > w.v.length() - n) ||
      (
        p.sampling != "rows" &&
        (w.t.length() != w.v.length() || w.t.length() < 2)
      ) {
      raise InvalidTrace("列长度不一致。")
    }
  }
  let readers = FixedArray::makei(waves.length(), fn(i) {
    cursor(waves[i], times[0])
  })
  let half = (1 << (p.bits - 1)).to_double()
  let samples = @dsp.zeroes(n)
  let mut maximum = @double.neg_infinity
  let mut minimum = @double.infinity
  let mut dc = 0.0
  let mut clip = 0
  let mut max_gap = 0.0
  let mut near = 0
  let mut first_clip = -1
  let mut first_near = -1
  let mut max_gap_at = -1
  let mut first_raw = 0.0
  let signed = p.mode == "signed"
  for j in 0..<n {
    let mut raw = 0.0
    for k in 0..<waves.length() {
      let w = waves[k]
      let value = if p.sampling == "rows" {
        w.v[when.row0 + j]
      } else {
        readers[k].read(times[j], tol)
      }
      if readers[k].gap > max_gap {
        max_gap = readers[k].gap
        max_gap_at = j
      }
      if !value.is_finite() {
        raise UndefinedValue(w.name, j + 1, times[j])
      }
      if p.mode == "bits" {
        raw = raw * 2.0 + (if value >= p.logic { 1.0 } else { 0.0 })
        if w.high > w.low && (value - p.logic).abs() < 0.05 * (w.high - w.low) {
          if near == 0 {
            first_near = j
          }
          near = near + 1
        }
      } else {
        raw = if k == 0 { value } else { raw - value }
      }
    }
    let v = if digital {
      if raw != raw.floor() ||
        raw < (if signed { -half } else { 0.0 }) ||
        raw >= (if signed { half } else { 2.0 * half }) {
        raise OutOfRange(j + 1, raw, p.bits)
      }
      if p.twos && !signed && raw >= half {
        raw = raw - 2.0 * half
      }
      raw / half - (if signed || p.twos { 0.0 } else { 1.0 })
    } else {
      (raw - p.offset) / p.normalizedBy
    }
    if !v.is_finite() || v.abs() > 1.0e10 {
      raise InvalidTrace(
        "幅度超出范围，请核对满量程与信号单位。",
      )
    }
    samples[j] = v
    if j == 0 {
      first_raw = raw
    }
    minimum = Double::min(minimum, v)
    maximum = Double::max(maximum, v)
    dc = dc + v
    if v.abs() > 1.00000001 {
      if clip == 0 {
        first_clip = j
      }
      clip = clip + 1
    }
  }
  {
    samples,
    firstRaw: first_raw,
    minimum,
    maximum,
    dc: dc / n.to_double(),
    clip,
    maxGap: max_gap,
    near,
    firstClip: first_clip,
    firstNear: first_near,
    maxGapAt: max_gap_at,
  }
}

///|
/// Count transitions between adjacent delay settings. Even a narrow pulse
/// returning to its starting code contributes both crossings.
pub fn count_transitions(
  w : Trace,
  p : SamplePlan,
  times : FixedArray[Double],
  start : Double,
  step : Double,
  hits : FixedArray[UInt32],
) -> Unit {
  let t = w.t
  let n = hits.length()
  if n == 0 || step <= 0.0 || t.length() != w.v.length() {
    return
  }
  let mut edge = 0
  for i in 1..<t.length() {
    let a = w.v[i - 1]
    let b = w.v[i]
    if a == b {
      continue
    }
    let mut cross = t[i]
    if p.mode == "bits" && (a + b).is_finite() {
      if (a >= p.logic) == (b >= p.logic) {
        continue
      }
      if !w.hold {
        cross = t[i - 1] + (t[i] - t[i - 1]) * (p.logic - a) / (b - a)
      }
    }
    let instant = cross * w.scale
    while edge < times.length() &&
          times[edge] - p.phaseSec + start + (n - 1).to_double() * step <
          instant - step * 1.0e-7 {
      edge = edge + 1
    }
    if edge == times.length() {
      break
    }
    for j in edge..<times.length() {
      let offset = (instant - times[j] + p.phaseSec - start) / step
      if offset < -1.0e-7 {
        break
      }
      let bin = (offset - 1.0e-7).ceil().to_int()
      if bin >= 0 && bin < n {
        hits[bin] = hits[bin] + 1U
      }
    }
  }
}
