///|
/// The acquisition planner computes a common interval for all signal
/// channels. The trigger determines event times, not signal coverage.
pub(all) struct Coverage {
  first : Double
  last : Double
  shared : Bool
  start : Double
  end : Double
  tolerance : Double
}

///|
pub(all) struct PreviewRange {
  start : Int32
  left : Double
  right : Double
}

///|
pub(all) struct Flag {
  index : Int32
  title : String
}

///|
pub(all) struct Capture {
  coverage : Coverage
  timing : Timeline
  values : Acquisition
  flags : FixedArray[Flag]
}

///|
#derive(Debug)
pub suberror CaptureError {
  Outside(Double, Double)
  BrokenClock(Double, Int32, Double, Double)
  Sample(SampleError)
  Configuration(String)
}

///|
pub fn check_selection(
  p : SamplePlan,
  ids : FixedArray[Int32],
  clock : Int32,
) -> String {
  let voltage = p.mode == "volt" || p.mode == "diff"
  if p.bits < 1 || p.bits > 24 {
    return "位宽需要在 1 到 24 bit 之间。"
  }
  if voltage && !(p.normalizedBy > 0.0) {
    return "满量程峰值必须大于 0。"
  }
  if !(p.fs >= 0.001 && p.fs <= 1.0e14) {
    return "采样频率超出范围。"
  }
  if p.skip < 0 || p.stride < 1 {
    return "跳过点数需为非负整数，边沿间隔需为正整数。"
  }
  if p.mode == "bits" &&
    (ids.length() != p.bits || ids.iter().any(fn(i) { i < 0 })) {
    return "没有足够的位信号，请检查位宽和每一位的信号映射。"
  }
  for i in 0..<ids.length() {
    for j in 0..<i {
      if ids[i] == ids[j] {
        return "信号重复。请检查差分正负端或每一位的映射。"
      }
    }
  }
  if p.sampling == "edge" && ids.iter().any(fn(k) { k == clock }) {
    return "时钟不应包含在所选信号中，请重新选择时钟或位列。"
  }
  ""
}

///|
pub fn coverage(
  waves : FixedArray[Trace],
  clock : Trace?,
  p : SamplePlan,
  start : Double?,
  end : Double?,
) -> Coverage raise CaptureError {
  let absent = "重采样需要每条波形的时间轴，请选择时间列。"
  if waves.length() == 0 {
    raise Configuration(
      "请选择有效的信号列，信号与时间列不能相同。",
    )
  }
  if p.sampling == "edge" {
    guard clock is Some(c) && c.t.length() > 0 else {
      raise Configuration(absent)
    }
  }
  let mut first = @double.neg_infinity
  let mut last = @double.infinity
  let mut shared = false
  for i in 0..<waves.length() {
    let w = waves[i]
    if w.v.length() == 0 {
      raise Configuration(w.name + " 没有采样值。")
    }
    let timed = w.t.length() != 0
    if !timed && p.sampling != "rows" {
      raise Configuration(absent)
    }
    if timed && w.t.length() != w.v.length() {
      raise Configuration(
        w.name +
        " 与所选时间轴长度不一致，请选择对应的 X 列。",
      )
    }
    let left = if timed { w.t[0] * w.scale } else { 0.0 }
    let right = if timed {
      w.t[w.t.length() - 1] * w.scale
    } else {
      (w.v.length() - 1).to_double() / p.fs
    }
    if i > 0 && (left != first || right != last) {
      shared = true
    }
    first = Double::max(first, left)
    last = Double::min(last, right)
  }
  if !(last > first) {
    raise Configuration("所选信号没有共同的有效时间范围。")
  }
  let from = start.unwrap_or(first)
  let to = end.unwrap_or(last)
  let scale = Double::max(
    Double::max(first.abs(), last.abs()),
    Double::max(from.abs(), to.abs()),
  )
  let tolerance = Double::max(1.0e-25, scale * 2.220446049250313e-16 * 24.0)
  if from < first - tolerance || to > last + tolerance {
    raise Outside(first, last)
  }
  if !(to > from) {
    raise Configuration("结束时间必须大于起始时间。")
  }
  { first, last, shared, start: from, end: to, tolerance, }
}

///|
/// Reject gross clock-period errors before digitising the signals. Report
/// the actual neighboring timestamps, including any first-sample offset.
pub fn capture(
  waves : FixedArray[Trace],
  clock : Trace?,
  p : SamplePlan,
  start : Double?,
  end : Double?,
) -> Capture raise CaptureError {
  let span = coverage(waves, clock, p, start, end)
  let timing = timeline(waves, clock, p, span.start, span.end, span.tolerance) catch {
    e => raise Sample(e)
  }
  if clock is Some(_) && timing.deltaPct > 20.0 {
    let i = timing.worstEdge
    raise BrokenClock(timing.deltaPct, i, timing.times[i - 1], timing.times[i])
  }
  let values = acquire(waves, p, timing, span.tolerance) catch {
    e => raise Sample(e)
  }
  let flags : Array[Flag] = []
  if values.clip > 0 {
    flags.push({ index: values.firstClip, title: "首次超量程", })
  }
  if values.near > 0 {
    flags.push({ index: values.firstNear, title: "首次靠近阈值", })
  }
  if clock is Some(_) && timing.deltaPct > 0.5 {
    flags.push({ index: timing.worstEdge, title: "最大周期偏差", })
  }
  if values.maxGap * timing.fs > 1.05 {
    flags.push({ index: values.maxGapAt, title: "最大插值间隔", })
  }
  { coverage: span, timing, values, flags: FixedArray::from_array(flags[:]), }
}

///|
/// Preview thirteen neighboring samples in absolute time. Scrubbing
/// never recomputes the timeline or changes the active FFT start.
pub fn Capture::preview_range(
  self : Capture,
  position : Double,
) -> PreviewRange? {
  let t = self.timing
  let times = t.times
  if times.length() < 13 || !(t.fs > 0.0) {
    return None
  }
  let last = times.length() - 13
  let k = if position.is_nan() {
    0
  } else {
    Double::max(0.0, Double::min(last.to_double(), position)).floor().to_int()
  }
  let left = Double::max(self.coverage.first, times[k] - 0.6 / t.fs)
  let right = Double::min(self.coverage.last, times[k + 12] + 0.65 / t.fs)
  Some({ start: k, left, right, })
}

///|
pub fn chosen_length(count : Int32, requested : Int32) -> Int32 {
  if requested == -1 {
    return count
  }
  if requested != 0 {
    return requested
  }
  if count < 1 {
    return 0
  }
  let mut n = 1
  while n <= count / 2 && n < 1048576 {
    n *= 2
  }
  n
}
