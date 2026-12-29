///|
pub(all) struct Interval {
  a : Double
  b : Double
}

///|
pub fn Interval::span(self : Interval) -> Double {
  self.b - self.a
}

///|
pub fn Interval::ordered(self : Interval) -> Interval {
  if self.a > self.b {
    { a: self.b, b: self.a, }
  } else {
    self
  }
}

///|
/// A zoom cannot move past the data or shrink to an interval whose
/// endpoints round to the same timestamp far from zero.
pub fn Interval::zoom(
  domain : Interval,
  start : Double,
  width : Double,
  dt : Double,
) -> Interval {
  if !start.is_finite() ||
    !width.is_finite() ||
    dt <= 0.0 ||
    !dt.is_finite() ||
    domain.span() <= 0.0 {
    return domain
  }
  let eps = 2.220446049250313e-16 *
    Double::max(domain.a.abs(), domain.b.abs()) *
    8.0
  let minimum = Double::min(domain.span(), Double::max(dt / 100.0, eps))
  let size = Double::min(domain.span(), Double::max(minimum, width))
  let a = Double::max(domain.a, Double::min(domain.b - size, start))
  { a, b: a + size, }
}

///|
pub(all) struct CursorRange {
  start : Int32
  end : Int32
  near : Int32
}

///|
/// Include samples exactly on A or B, with a small tolerance for time
/// conversion. The returned interval has an exclusive upper index.
/// The digital settling measurement always refers to A, even if B is first.
pub fn Lane::between(
  self : Lane,
  cursors : Interval,
  dt : Double,
) -> CursorRange {
  let ordered = cursors.ordered()
  let start = self.lower(ordered.a - dt * 1.0e-8, false)
  let end = self.lower(ordered.b + dt * 1.0e-8, true)
  let i = self.lower(cursors.a, false)
  let near = if i == self.v.length() ||
    (i > 0 && cursors.a - self.time(i - 1) < self.time(i) - cursors.a) {
    i - 1
  } else {
    i
  }
  { start, end, near, }
}

///|
pub fn Lane::initial_window(
  self : Lane,
  start : Int32,
  fs : Double,
  edge : Bool,
) -> Interval? {
  let n = self.v.length()
  if start < 0 ||
    start >= n ||
    !fs.is_finite() ||
    fs <= 0.0 ||
    (self.t.length() > 0 && self.t.length() != n) {
    return None
  }
  fn time(i : Int32) -> Double {
    if self.t.length() > 0 {
      self.time(i)
    } else {
      i.to_double() / fs
    }
  }
  let pad = if edge { 1.0 / fs * 0.55 } else { 0.0 }
  let count = if edge { 7 } else { 127 }
  let a = time(start) - pad
  let b = time(Int32::min(n - 1, start + count)) + pad
  if b > a {
    Some({ a, b, })
  } else {
    Some({ a: a - 0.5 / fs, b: b + 0.5 / fs, })
  }
}

///|
pub fn Lane::initial_cursors(
  self : Lane,
  start : Int32,
  edge : Bool,
) -> Interval? {
  let n = self.v.length()
  if start < 0 || start >= n || (self.t.length() > 0 && self.t.length() != n) {
    return None
  }
  let count = if edge { 4 } else { 63 }
  Some({ a: self.time(start), b: self.time(Int32::min(n - 1, start + count)), })
}

///|
pub fn Lane::domain(self : Lane, channels : FixedArray[Lane]) -> Interval? {
  if self.v.length() == 0 {
    return None
  }
  let mut a = self.time(0)
  let mut b = self.time(self.v.length() - 1)
  for lane in channels {
    if lane.v.length() == 0 {
      continue
    }
    a = Double::min(a, lane.time(0))
    b = Double::max(b, lane.time(lane.v.length() - 1))
  }
  Some({ a, b, })
}

///|
/// Interpret normalized code centres only for digital records. Analog
/// samples pass through without allocating another waveform buffer.
pub fn output_values(
  samples : FixedArray[Double],
  bits : Int32,
) -> FixedArray[Double] {
  if bits < 1 || bits > 32 {
    return samples
  }
  let values = @dsp.zeroes(samples.length())
  for i in 0..<samples.length() {
    values[i] = @dsp.offset_code(samples[i], bits)
  }
  values
}

///|
pub fn bus_text(v : Double, base : Int32, bits : Int32) -> String? {
  if !(base is (2 | 16)) ||
    bits < 1 ||
    bits > 32 ||
    !v.is_finite() ||
    v.floor() != v ||
    v.abs() > 9007199254740991.0 {
    return None
  }
  let width = if base == 16 { (bits + 3) / 4 } else { bits }
  let word = v.to_int64().to_string(radix=base).to_upper().pad_start(width, '0')
  Some(if base == 16 { "0x" + word } else { word })
}

///|
pub(all) struct LaneMetadata {
  id : Int32
  kind : String
  name : String
  unit : String
  n : Int32
}

///|
pub(all) struct LanePlan {
  id : Int32
  name : String
  unit : String
  bus : Bool
  digital : Bool
  main : Bool
  required : Bool
}

///|
/// Group channels by clock, sampled bit lines and auxiliary traces.
/// Preserve their original order inside each group, even when the
/// selected conversion maps the least significant bit first.
pub fn lane_plan(
  channels : FixedArray[LaneMetadata],
  used : FixedArray[Int32],
  mode : String,
  time : Int32,
  clock : Int32,
  edge : Bool,
) -> FixedArray[LanePlan] {
  let groups : Array[Array[LanePlan]] = [[], [], []]
  for c in channels {
    if c.kind == "time" || time == c.id || c.n < 2 {
      continue
    }
    let main = used.iter().any(fn(id) { id == c.id })
    let digital = main && mode != "volt" && mode != "diff"
    let bus = c.kind == "bus" || (digital && mode != "bits")
    let unit = if bus {
      "code"
    } else if c.unit != "" {
      c.unit
    } else if c.kind == "logic" {
      "logic"
    } else {
      "V"
    }
    let priority = if c.id == clock { 0 } else if digital { 1 } else { 2 }
    groups[priority].push({
      id: c.id,
      name: c.name,
      unit,
      bus,
      digital,
      main,
      required: main || (edge && c.id == clock),
    })
  }
  let list : Array[LanePlan] = []
  for group in groups {
    list.append(group)
  }
  FixedArray::from_array(list[:])
}
