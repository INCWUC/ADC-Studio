///|
/// A monotonic analog trace or a held logic signal. Times are in original
/// units, scale converts them to seconds. An empty axis represents row data.
pub(all) struct Trace {
  name : String
  t : FixedArray[Double]
  v : FixedArray[Double]
  scale : Double
  hold : Bool
  low : Double
  high : Double
}

///|
pub(all) struct SamplePlan {
  sampling : String
  mode : String
  bits : Int32
  fs : Double
  skip : Int32
  stride : Int32
  phaseSec : Double
  threshold : Double
  falling : Bool
  logic : Double
  twos : Bool
  offset : Double
  normalizedBy : Double
}

///|
pub(all) struct ChannelStats {
  min : Double
  max : Double
  fs : Double
  bad : Int32
  duplicates : Int32
}

///|
pub fn channel_stats(
  data : FixedArray[Double],
  time : Bool,
  scale : Double,
) -> ChannelStats {
  let n = data.length()
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  let mut duplicates = 0
  let mut bad = 0
  let mut ordered = true
  for i in 0..<n {
    let x = data[i]
    if !x.is_finite() {
      bad = bad + 1
      continue
    }
    low = Double::min(low, x)
    high = Double::max(high, x)
    if time && i > 0 {
      if x == data[i - 1] {
        duplicates = duplicates + 1
      }
      if x < data[i - 1] {
        ordered = false
      }
    }
  }
  let mut fs = 0.0
  if time && bad == 0 && ordered && duplicates == 0 && n > 1 {
    let dt = (high - low) / (n - 1).to_double()
    fs = 1.0 / (dt * scale)
    for i in 1..<n {
      if (data[i] - data[i - 1] - dt).abs() > 0.005 * dt {
        fs = 0.0
        break
      }
    }
  }
  { min: low, max: high, fs, bad, duplicates, }
}

///|
/// First index whose value is >= the key (or strictly greater for right bounds).
pub fn lower(t : FixedArray[Double], v : Double, after : Bool) -> Int32 {
  let mut lo = 0
  let mut hi = t.length()
  while lo < hi {
    let mid = lo + (hi - lo) / 2
    if t[mid] < v || (after && t[mid] == v) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  lo
}

///|
#derive(Debug)
pub suberror SampleError {
  InvalidTrace(String)
  NotEnough(Int32)
  InvalidClock(String, Double)
  UndefinedValue(String, Int32, Double)
  OutOfRange(Int32, Double, Int32)
}

///|
pub fn check_times(t : FixedArray[Double], name : String) -> String {
  if t.length() < 2 {
    return name + " 的时间点不足。"
  }
  for i in 0..<t.length() {
    if !t[i].is_finite() {
      return name +
        " 的时间轴第 " +
        (i + 1).to_string() +
        " 行为空或无效。"
    }
    if i > 0 && t[i] < t[i - 1] {
      return name +
        " 的时间轴在第 " +
        (i + 1).to_string() +
        " 行回跳，可能含有多个仿真工况，请按单条瞬态轨迹导出。"
    }
  }
  ""
}

///|
fn checked_length(count : Double) -> Int32 raise SampleError {
  if count < 64.0 {
    raise NotEnough(if count <= 0.0 { 0 } else { count.to_int() })
  }
  if !count.is_finite() || count > 2097152.0 {
    raise InvalidTrace(
      "取样超过 2,097,152 点，请缩小时间范围或降低目标采样率。",
    )
  }
  count.to_int()
}

///|
fn clock_edges(
  w : Trace,
  s : SamplePlan,
  from : Double,
  to : Double,
  tol : Double,
) -> FixedArray[Double] raise SampleError {
  let t = w.t
  let v = w.v
  let times = blocks()
  let mut count = 0
  for i in 1..<v.length() {
    let a = v[i - 1]
    let b = v[i]
    if !a.is_finite() || !b.is_finite() {
      if t[i] * w.scale >= from - tol &&
        t[i - 1] * w.scale <= to + tol &&
        count > 0 {
        raise InvalidClock(w.name, t[i] * w.scale)
      }
      continue
    }
    let crosses = if s.falling {
      a >= s.threshold && b < s.threshold
    } else {
      a < s.threshold && b >= s.threshold
    }
    if !crosses {
      continue
    }
    let edge = if w.hold {
      t[i]
    } else {
      t[i - 1] + (t[i] - t[i - 1]) * (s.threshold - a) / (b - a)
    }
    let sample = edge * w.scale + s.phaseSec
    if sample < from - tol || sample > to + tol {
      continue
    }
    count = count + 1
    if (count - 1) % s.stride != 0 || (count - 1) / s.stride < s.skip {
      continue
    }
    if times.size >= 2097152 {
      raise InvalidTrace(
        "边沿过多，请限制时间范围或增大边沿间隔。",
      )
    }
    times.put(sample)
  }
  if times.size == 0 {
    raise InvalidTrace(
      "没有检测到可用的时钟边沿。请检查时钟、方向、阈值与时间范围。",
    )
  }
  times.finish(checked_length(times.size.to_double()))
}

///|
pub(all) struct Timeline {
  times : FixedArray[Double]
  row0 : Int32
  fs : Double
  minPeriod : Double
  maxPeriod : Double
  worstEdge : Int32
  deltaPct : Double
}

///|
/// Compute row, uniform grid, or edge-aligned sample instants. Uniformity
/// is measured against the mean period, independently of origin.
pub fn timeline(
  waves : FixedArray[Trace],
  clock : Trace?,
  s : SamplePlan,
  from : Double,
  to : Double,
  tol : Double,
) -> Timeline raise SampleError {
  if waves.length() == 0 ||
    s.skip < 0 ||
    s.stride < 1 ||
    s.fs < 0.001 ||
    s.fs > 1.0e14 ||
    !s.fs.is_finite() ||
    !(to > from) {
    raise InvalidTrace("请检查时间范围或采样设置。")
  }
  for w in waves {
    if w.t.length() > 0 && w.t.length() != w.v.length() {
      raise InvalidTrace("列长度不一致。")
    }
    if s.sampling != "rows" && w.t.length() == 0 {
      raise InvalidTrace(
        "重采样需要每条波形的时间轴，请选择时间列。",
      )
    }
  }
  let base = waves[0]
  let x = base.t
  let mut first_row = 0
  let times = match s.sampling {
    "rows" => {
      for w in waves {
        if (w.t.length() == 0) != (x.length() == 0) {
          raise InvalidTrace(
            "部分信号缺少时间轴，请统一时间列。",
          )
        }
      }
      let begin = if x.length() > 0 {
        lower(x, (from - tol) / base.scale, false).to_double()
      } else {
        Double::max(0.0, ((from - tol) * s.fs).ceil())
      }
      let stop = if x.length() > 0 {
        lower(x, (to + tol) / base.scale, true)
      } else {
        Double::min(
          base.v.length().to_double(),
          ((to + tol) * s.fs).floor() + 1.0,
        ).to_int()
      }
      let count = checked_length(stop.to_double() - begin - s.skip.to_double())
      first_row = begin.to_int() + s.skip
      let a = @dsp.zeroes(count)
      for i in 0..<count {
        let j = i + first_row
        a[i] = if x.length() > 0 {
          x[j] * base.scale
        } else {
          j.to_double() / s.fs
        }
      }
      for i in 1..<waves.length() {
        let w = waves[i]
        if w.v.length() < stop {
          raise InvalidTrace(
            "列长度不一致。请用固定采样率或时钟边沿对齐波形。",
          )
        }
        if w.t.length() > 0 && !physical_equal(w.t, x) {
          for k in 0..<count {
            if (w.t[k + first_row] * w.scale - a[k]).abs() > tol {
              raise InvalidTrace(
                "所选信号的 X 列时间点不同。请改用固定采样率或时钟边沿对齐。",
              )
            }
          }
        }
      }
      a
    }
    "grid" => {
      let start = from + s.phaseSec + s.skip.to_double() / s.fs
      if s.phaseSec < 0.0 {
        raise InvalidTrace("固定取样的延时请填写非负值。")
      }
      let count = checked_length(((to - start + tol) * s.fs).floor() + 1.0)
      let a = @dsp.zeroes(count)
      for i in 0..<count {
        a[i] = start + i.to_double() / s.fs
      }
      a
    }
    "edge" => {
      guard clock is Some(c) else {
        raise InvalidTrace("请选择取样时钟。")
      }
      if c.t.length() != c.v.length() || c.t.length() < 2 {
        raise InvalidTrace("时钟缺少有效的时间轴。")
      }
      clock_edges(c, s, from, to, tol)
    }
    _ => raise InvalidTrace("取样方式无效。")
  }
  let n = times.length()
  let fs = if s.sampling == "edge" || (s.sampling == "rows" && x.length() > 0) {
    (n - 1).to_double() / (times[n - 1] - times[0])
  } else {
    s.fs
  }
  if !fs.is_finite() || fs < 0.001 || fs > 1.0e14 {
    raise InvalidTrace(
      "无法推算采样率，请核对时间单位与数据顺序。",
    )
  }
  let mut low = @double.infinity
  let mut high = 0.0
  let mut worst = 1
  for i in 1..<n {
    let dt = times[i] - times[i - 1]
    if !(dt > 0.0) {
      raise InvalidTrace(
        "存在重复或倒序的采样时刻。请改用固定采样率，或检查时钟阈值。",
      )
    }
    low = Double::min(low, dt)
    high = Double::max(high, dt)
    if (dt * fs - 1.0).abs() >
      ((times[worst] - times[worst - 1]) * fs - 1.0).abs() {
      worst = i
    }
  }
  let delta = 100.0 *
    Double::max((high * fs - 1.0).abs(), (1.0 - low * fs).abs())
  if s.sampling == "rows" && delta > 0.5000001 {
    raise InvalidTrace(
      "检测到非等间隔时间点。请切换为「固定采样率」并填写 ADC 采样率，或按「时钟边沿」取样。",
    )
  }
  {
    times,
    row0: first_row,
    fs,
    minPeriod: low,
    maxPeriod: high,
    worstEdge: worst,
    deltaPct: delta,
  }
}
