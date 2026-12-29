///|
pub(all) struct TracePreview {
  time : FixedArray[Double]
  value : FixedArray[Double]
}

///|
pub(all) struct Point {
  t : Double
  v : Double
  raw : Double
}

///|
pub(all) struct WindowPreview {
  time : FixedArray[Double]
  value : FixedArray[Double]
  points : FixedArray[Point]
  events : FixedArray[Double]
  step : Bool
  approx : Bool
}

///|
/// Keep the two extrema of each bucket in chronological order.
pub fn envelope(w : Trace, begin : Double, end_time : Double) -> TracePreview {
  let t = w.t
  if t.length() == 0 || t.length() != w.v.length() {
    return { time: [], value: [], }
  }
  let lo = Int32::max(0, lower(t, begin / w.scale, false) - 1)
  let hi = Int32::min(t.length(), lower(t, end_time / w.scale, true) + 1)
  let stride = Int32::max(1, (hi - lo + 499) / 500)
  let time : Array[Double] = []
  let value : Array[Double] = []
  fn put(k : Int32) -> Unit {
    time.push(t[k] * w.scale)
    value.push(w.v[k])
  }
  for i = lo; i < hi; i = i + stride {
    let mut mn = i
    let mut mx = i
    for j in (i + 1)..<Int32::min(i + stride, hi) {
      if w.v[j] < w.v[mn] {
        mn = j
      }
      if w.v[j] > w.v[mx] {
        mx = j
      }
    }
    put(Int32::min(mn, mx))
    if mn != mx {
      put(Int32::max(mn, mx))
    }
  }
  {
    time: FixedArray::from_array(time[:]),
    value: FixedArray::from_array(value[:]),
  }
}

///|
/// Collect breakpoints in the displayed time interval only. On very dense
/// traces use extrema plus a regular mesh; never decimate acquisition data.
fn preview_times(
  waves : FixedArray[Trace],
  p : SamplePlan,
  left : Double,
  right : Double,
  points : FixedArray[Point],
  tol : Double,
) -> (Array[Double], Bool) {
  let mut count = 0
  let intervals = FixedArray::makei(waves.length(), fn(i) {
    let w = waves[i]
    let lo = lower(w.t, left / w.scale, false)
    let hi = lower(w.t, right / w.scale, true)
    count = count + hi - lo
    (lo, hi)
  })
  let ticks = [left, right]
  for point in points {
    ticks.push(point.t)
  }
  if count > 2400 {
    for w in waves {
      for t in envelope(w, left, right).time {
        if left < t && t < right {
          ticks.push(t)
        }
      }
      if ticks.length() > 3200 {
        break
      }
    }
    for j in 1..<640 {
      ticks.push(left + (right - left) * j.to_double() / 640.0)
    }
  } else {
    for i in 0..<waves.length() {
      let w = waves[i]
      let t = w.t
      let (lo, hi) = intervals[i]
      for j in lo..<hi {
        ticks.push(t[j] * w.scale)
      }
      if p.mode != "bits" || w.hold {
        continue
      }
      for j = Int32::max(lo, 1); j <= Int32::min(hi, t.length() - 1); j = j + 1 {
        let a = w.v[j - 1]
        let b = w.v[j]
        if !(a + b).is_finite() || (a >= p.logic) == (b >= p.logic) {
          continue
        }
        let cross = (t[j - 1] + (t[j] - t[j - 1]) * (p.logic - a) / (b - a)) *
          w.scale
        let after = cross +
          Double::max(tol * 2.0, (t[j] - t[j - 1]) * w.scale * 1.0e-8)
        if after > left && after < right {
          ticks.push(after)
        }
      }
    }
  }
  ticks.sort()
  (ticks, count > 2400)
}

///|
/// Reconstruct a thirteen-sample preview at an arbitrary offset. Derive
/// analog raw voltages from the original traces instead of a rounded code.
pub fn preview(
  waves : FixedArray[Trace],
  p : SamplePlan,
  clock : Bool,
  timing : Timeline,
  samples : FixedArray[Double],
  start : Int32,
  left : Double,
  right : Double,
  tol : Double,
) -> WindowPreview raise SampleError {
  let digital = p.mode != "volt" && p.mode != "diff"
  let times = timing.times
  if waves.length() == 0 ||
    samples.length() != times.length() ||
    start < 0 ||
    start > times.length() - 13 ||
    p.bits < 1 ||
    p.bits > 24 {
    raise InvalidTrace("预览范围无效。")
  }
  let mut empty = false
  let mut step = true
  for w in waves {
    if w.t.length() == 0 {
      empty = true
    } else if w.v.length() != w.t.length() {
      raise InvalidTrace("时间轴与信号长度不同。")
    }
    if !w.hold && !digital {
      step = false
    }
    if p.sampling == "rows" &&
      (timing.row0 < 0 || timing.row0 > w.v.length() - samples.length()) {
      raise InvalidTrace("信号长度不足。")
    }
  }
  let half = (1 << (p.bits - 1)).to_double()
  let reads = FixedArray::makei(waves.length(), fn(i) {
    cursor(waves[i], times[start])
  })
  let points : Array[Point] = []
  for i in start..<(start + 13) {
    let t = times[i]
    let v = samples[i]
    let mut raw = 0.0
    if digital {
      raw = (v + (if p.twos || p.mode == "signed" { 0.0 } else { 1.0 })) * half
    } else {
      for k in 0..<waves.length() {
        let a = if p.sampling == "rows" {
          waves[k].v[timing.row0 + i]
        } else {
          reads[k].read(t, tol)
        }
        raw = if k == 0 { a } else { raw - a }
      }
    }
    points.push({ t, v, raw, })
  }
  let points = FixedArray::from_array(points[:])
  let events : Array[Double] = []
  if clock {
    for j = lower(times, left + p.phaseSec, false)
        j < times.length() && times[j] <= right + p.phaseSec
        j = j + 1 {
      events.push(times[j] - p.phaseSec)
    }
  }
  let events = FixedArray::from_array(events[:])
  if empty {
    return { time: [], value: [], step, approx: false, points, events, }
  }
  let (ticks, approx) = preview_times(waves, p, left, right, points, tol)
  let readers = FixedArray::makei(waves.length(), fn(i) {
    cursor(waves[i], left)
  })
  let time : Array[Double] = []
  let value : Array[Double] = []
  for t in ticks {
    if time.length() > 0 && time[time.length() - 1] == t {
      continue
    }
    let mut v = 0.0
    for i in 0..<waves.length() {
      let y = readers[i].read(t, tol)
      if !y.is_finite() {
        v = @double.not_a_number
        break
      }
      v = if p.mode == "bits" {
        2.0 * v + (if y >= p.logic { 1.0 } else { 0.0 })
      } else if i == 0 {
        y
      } else {
        v - y
      }
    }
    if digital && p.twos && p.mode != "signed" && v >= half {
      v = v - 2.0 * half
    }
    if step &&
      value.length() > 0 &&
      value[value.length() - 1] == v &&
      t != right {
      continue
    }
    time.push(t)
    value.push(v)
  }
  {
    time: FixedArray::from_array(time[:]),
    value: FixedArray::from_array(value[:]),
    step,
    approx,
    points,
    events,
  }
}
