///|
/// A display lane may have an explicit, non-decreasing set of time stamps
/// or be uniformly spaced (empty t). A nonfinite threshold denotes a bus.
pub(all) struct Lane {
  t : FixedArray[Double]
  v : FixedArray[Double]
  scale : Double
  hold : Bool
  digital : Bool
  threshold : Double
}

///|
pub fn Lane::time(self : Lane, index : Int32) -> Double {
  (if self.t.length() > 0 { self.t[index] } else { index.to_double() }) *
  self.scale
}

///|
pub fn Lane::lower(self : Lane, t : Double, after : Bool) -> Int32 {
  let mut lo = 0
  let mut hi = self.v.length()
  while lo < hi {
    let mid = lo + (hi - lo) / 2
    let x = self.time(mid)
    if x < t || (after && x == t) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  lo
}

///|
pub fn Lane::value(self : Lane, t : Double) -> Double {
  let i = self.lower(t, true) - 1
  if i < 0 || t > self.time(self.v.length() - 1) {
    return @double.not_a_number
  }
  if self.hold || i == self.v.length() - 1 || self.time(i) == t {
    return self.v[i]
  }
  self.v[i] +
  (self.v[i + 1] - self.v[i]) *
  (t - self.time(i)) /
  (self.time(i + 1) - self.time(i))
}

///|
fn Lane::crossing(self : Lane, i : Int32) -> Double {
  let a = self.v[i - 1]
  let b = self.v[i]
  let threshold = self.threshold
  if !(a + b).is_finite() || a == b {
    return @double.not_a_number
  }
  if !threshold.is_finite() {
    return self.time(i)
  }
  if (a >= threshold) == (b >= threshold) {
    return @double.not_a_number
  }
  if self.hold {
    return self.time(i)
  }
  self.time(i - 1) +
  (self.time(i) - self.time(i - 1)) * (threshold - a) / (b - a)
}

///|
/// Distances from t to the last and next observed transitions. Infinity
/// means there was no transition on that side within the exported data.
pub fn margins(lanes : FixedArray[Lane], t : Double) -> FixedArray[Double] {
  let mut prev = @double.neg_infinity
  let mut next = @double.infinity
  for l in lanes {
    if !l.digital ||
      l.v.length() == 0 ||
      t < l.time(0) ||
      t > l.time(l.v.length() - 1) {
      continue
    }
    let pos = l.lower(t, true)
    for i = Int32::min(pos, l.v.length() - 1)
        i >= 1 && l.time(i) > prev
        i = i - 1 {
      let x = l.crossing(i)
      if x <= t {
        prev = x
        break
      }
    }
    for i = Int32::max(1, pos)
        i < l.v.length() && l.time(i - 1) < next
        i = i + 1 {
      let x = l.crossing(i)
      if x > t {
        next = x
        break
      }
    }
  }
  [t - prev, next - t]
}

///|
/// Preserve extrema, first and last points, and an explicit discontinuity
/// in each screen pixel. Do not fill gaps across an X or Z state.
pub fn display_indices(
  l : Lane,
  t0 : Double,
  t1 : Double,
  width : Double,
) -> FixedArray[Int32] {
  let n = l.v.length()
  if n == 0 || width <= 0.0 || t1 <= t0 {
    return []
  }
  let start = Int32::min(n - 1, Int32::max(l.lower(t0, false) - 1, 0))
  let end_index = Int32::min(n, l.lower(t1, true) + 1)
  if (end_index - start).to_double() < width * 4.0 {
    return FixedArray::makei(end_index - start, fn(i) { i + start })
  }
  let indices : Array[Int32] = []
  let mut a = start
  while a < end_index {
    let edge = t0 +
      (((l.time(a) - t0) * width / (t1 - t0)).floor() + 1.0) * (t1 - t0) / width
    let mut low = a
    let mut high = a
    let mut b = a + 1
    let mut gap = -1
    while b < end_index && l.time(b) < edge {
      if !l.v[b].is_finite() {
        gap = b
      } else {
        if l.v[b] < l.v[low] || !l.v[low].is_finite() {
          low = b
        }
        if l.v[b] > l.v[high] || !l.v[high].is_finite() {
          high = b
        }
      }
      b = b + 1
    }
    let bucket : FixedArray[Int32] = [a, low, high, b - 1, gap]
    bucket.sort()
    let mut last = -1
    for idx in bucket {
      if idx > last {
        indices.push(idx)
        last = idx
      }
    }
    a = b
  }
  FixedArray::from_array(indices[:])
}

///|
pub(all) struct Aligned {
  time : Double
  vp : Double
  vn : Double
  decision : Int32
}

///|
/// Align independently sampled top plates to a clock threshold. Here
/// delay is in seconds. A decision of -1 means no decision lane was supplied.
pub fn align(
  clock : Lane,
  vp : Lane,
  vn : Lane,
  decision : Lane?,
  n : Int32,
  skip : Int32,
  fall : Bool,
  level : Double,
  delay : Double,
) -> Result[FixedArray[Aligned], String] {
  let rows : Array[Aligned] = []
  let mut remaining = skip
  for i = 1; i < clock.v.length() && rows.length() < n; i = i + 1 {
    let x = clock.v[i - 1]
    let y = clock.v[i]
    if !(x + y).is_finite() {
      return Err("时钟有无效电平。")
    }
    if !(if fall { x >= level && y < level } else { x < level && y >= level }) {
      continue
    }
    if remaining > 0 {
      remaining = remaining - 1
      continue
    }
    let t = clock.time(i - 1)
    let time = (if clock.hold {
        clock.time(i)
      } else {
        t + (clock.time(i) - t) * (level - x) / (y - x)
      }) +
      delay
    let p = vp.value(time)
    let m = vn.value(time)
    let b = match decision {
      Some(d) => d.value(time)
      None => 0.0
    }
    if !(p + m + b).is_finite() {
      return Err(
        "取样超出有效范围或存在无效电平，请调整延时。",
      )
    }
    rows.push({
      time,
      vp: p,
      vn: m,
      decision: if decision is None {
        -1
      } else if b >= level {
        1
      } else {
        0
      },
    })
  }
  if rows.length() != n {
    return Err(
      "有效判决沿只有 " +
      rows.length().to_string() +
      " 个，需要 " +
      n.to_string() +
      " 个。请检查起点、阈值与边沿。",
    )
  }
  Ok(FixedArray::from_array(rows[:]))
}

///|
/// Select a simulator trace with its own time column. Duplicate timestamps
/// are legal at a logic transition, but a reversed time axis is not.
fn alignment_lane(columns : FixedArray[Column], id : Int32) -> Lane? {
  if id < 0 || id >= columns.length() {
    return None
  }
  let signal = columns[id]
  if signal.clock < 0 || signal.clock >= columns.length() || signal.clock == id {
    return None
  }
  let axis = columns[signal.clock]
  if axis.v.length() != signal.v.length() ||
    check_times(axis.v, signal.name) != "" {
    return None
  }
  Some({
    t: axis.v,
    v: signal.v,
    scale: if axis.scale == 0.0 {
      1.0
    } else {
      axis.scale
    },
    hold: signal.kind is ("logic" | "bus"),
    digital: false,
    threshold: @double.not_a_number,
  })
}

///|
pub(all) struct Plates {
  clk : Int32
  vp : Int32
  vn : Int32
  bit : Int32
}

///|
/// Align a conversion's differential top plates and optional comparator
/// decisions. Column numbers are zero-based. A negative bit index omits
/// the comparator signal. The delay is in seconds.
pub fn align_columns(
  columns : FixedArray[Column],
  ids : Plates,
  n : Int32,
  skip : Int32,
  fall : Bool,
  level : Double,
  delay : Double,
) -> Result[FixedArray[Aligned], String] {
  let issue = "请检查信号列及对应的单调时间轴。"
  guard alignment_lane(columns, ids.clk) is Some(clock) else {
    return Err(issue)
  }
  guard alignment_lane(columns, ids.vp) is Some(vp) else { return Err(issue) }
  guard alignment_lane(columns, ids.vn) is Some(vn) else { return Err(issue) }
  let bit = alignment_lane(columns, ids.bit)
  if ids.bit >= 0 && bit is None {
    return Err(issue)
  }
  if ids.clk == ids.vp ||
    ids.clk == ids.vn ||
    ids.clk == ids.bit ||
    ids.vp == ids.vn ||
    ids.vp == ids.bit ||
    ids.vn == ids.bit {
    return Err("时钟、两路顶板与判决信号必须独立。")
  }
  if n < 1 || skip < 0 || !level.is_finite() || !delay.is_finite() {
    return Err("请检查判决次数、起点、阈值与延时。")
  }
  align(clock, vp, vn, bit, n, skip, fall, level, delay)
}
