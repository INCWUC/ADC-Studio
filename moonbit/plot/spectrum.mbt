///|
/// Frequency-bin viewport. Area and cursor coordinates are indices into
/// the original real FFT, never indices into the reduced display path.
pub(all) struct Interval {
  lo : Int32
  hi : Int32
}

///|
pub(all) struct SpectrumView {
  lo : Int32
  hi : Int32
  first : Int32
  limit : Int32
  left : Double
  top : Double
  w : Double
  h : Double
  log : Bool
  maximum : Double
  depth : Double
  offset : Double
}

///|
fn clamp_i(i : Int32, low : Int32, high : Int32) -> Int32 {
  Int32::min(high, Int32::max(low, i))
}

///|
fn bounded(v : Double, low : Double, high : Double) -> Double {
  Double::min(high, Double::max(low, v))
}

///|
/// The log scale omits DC. PSD changes the vertical reference only;
/// retaining the raw bin coordinates allows overlays and markers to align.
pub fn viewport(
  width : Double,
  height : Double,
  first : Int32,
  limit : Int32,
  area : Interval?,
  log : Bool,
  highest : Double,
  depth : Double,
  offset : Double,
) -> SpectrumView {
  let small = width < 540.0
  let left = if small { 43.0 } else { 56.0 }
  let right = if small { 17.0 } else { 28.0 }
  let top = if small { 28.0 } else { 31.0 }
  let bottom = if small { 39.0 } else { 44.0 }
  let safe = if highest.is_finite() { highest } else { 0.0 }
  let maximum = ((offset + Double::max(0.0, safe - 0.00001)) / 20.0).ceil() *
    20.0
  let bounds = area.unwrap_or({ lo: first, hi: limit, })
  let minimum = Int32::max(first, if log { 1 } else { 0 })
  let lo = clamp_i(bounds.lo, minimum, Int32::max(minimum, limit - 2))
  let hi = clamp_i(bounds.hi, lo + 1, Int32::max(lo + 1, limit))
  {
    lo,
    hi,
    first,
    limit,
    left,
    top,
    w: Double::max(1.0, width - left - right),
    h: Double::max(1.0, height - top - bottom),
    log,
    maximum,
    depth,
    offset,
  }
}

///|
pub fn SpectrumView::x(self : SpectrumView, index : Double) -> Double {
  let lo = self.lo.to_double()
  let hi = self.hi.to_double()
  let f = if self.log {
    @math.ln(Double::max(index, lo) / lo) / @math.ln(hi / lo)
  } else {
    (index - lo) / (hi - lo)
  }
  self.left + self.w * f
}

///|
pub fn SpectrumView::bin_x(self : SpectrumView, index : Int32) -> Double {
  self.x(index.to_double())
}

///|
pub fn SpectrumView::y(self : SpectrumView, level : Double) -> Double {
  self.top +
  self.h * bounded((self.maximum - level - self.offset) / self.depth, 0, 1)
}

///|
pub fn SpectrumView::index_at(self : SpectrumView, px : Double) -> Int32 {
  let ratio = bounded((px - self.left) / self.w, 0, 1)
  let lo = self.lo.to_double()
  let hi = self.hi.to_double()
  let index = if self.log {
    lo * @math.pow(hi / lo, ratio)
  } else {
    lo + (hi - lo) * ratio
  }
  clamp_i((index + 0.5).floor().to_int(), self.lo, self.hi)
}

///|
pub fn SpectrumView::contains(self : SpectrumView, bin : Int32) -> Bool {
  bin >= self.lo && bin <= self.hi
}

///|
pub fn SpectrumView::zoom(
  self : SpectrumView,
  factor : Double,
  cursor : Int32,
  peak : Int32,
) -> Interval? {
  let span = self.hi - self.lo
  let total = self.limit - self.first
  let width = span.to_double() * factor
  if factor > 1.0 && width >= total.to_double() {
    return None
  }
  let center = if self.contains(cursor) {
    cursor
  } else if self.contains(peak) {
    peak
  } else {
    (self.lo + self.hi + 1) / 2
  }
  let distance = clamp_i(
    (width + 0.5).floor().to_int(),
    Int32::min(10, total),
    total,
  )
  let start = clamp_i(center - distance / 2, self.first, self.limit - distance)
  Some({ lo: start, hi: start + distance, })
}

///|
/// Generate the SVG path after grouping bins in subpixel space. In a log
/// view bucket widths in Hz vary, so a fixed sample stride is unsuitable.
pub fn SpectrumView::path(
  self : SpectrumView,
  values : FixedArray[Double],
  scale : Double,
  format : (Double) -> String,
) -> String {
  let out = StringBuilder()
  let mut last = -1
  let mut peak = @double.neg_infinity
  let mut floor = @double.infinity
  let mut at = 0.0
  let mut started = false
  fn flush() -> Unit {
    if last < 0 || !peak.is_finite() {
      return
    }
    out.write_string(
      (if started { " L" } else { "M" }) +
      format(at) +
      " " +
      format(self.y(peak)),
    )
    if peak != floor {
      out.write_string("V" + format(self.y(floor)))
    }
    started = true
  }
  let first = Int32::max(0, self.lo)
  let stop = Int32::min(self.hi + 1, values.length())
  for i in first..<stop {
    let x = self.bin_x(i)
    let bucket = (x * scale).floor().to_int()
    if bucket != last {
      flush()
      last = bucket
      at = x
      peak = @double.neg_infinity
      floor = @double.infinity
    }
    if values[i].is_finite() {
      peak = Double::max(peak, values[i])
      floor = Double::min(floor, values[i])
    }
  }
  flush()
  out.to_string()
}

///|
/// Aim for 5 dB subdivisions when possible. Preserve both endpoints even
/// for unconventional display ranges.
pub fn SpectrumView::y_ticks(self : SpectrumView) -> FixedArray[Double] {
  let candidates = if self.h < 195.0 {
    [4, 5, 3]
  } else if self.h < 230.0 {
    [6, 5, 4]
  } else {
    [8, 9, 7, 6, 5, 4]
  }
  let mut n = 4
  for i in candidates {
    if self.depth.to_int() % (i * 5) == 0 {
      n = i
      break
    }
  }
  FixedArray::makei(n + 1, fn(i) {
    self.maximum - i.to_double() * self.depth / n.to_double()
  })
}

///|
pub fn SpectrumView::x_ticks(
  self : SpectrumView,
  small : Bool,
  df : Double,
  unit : Double,
) -> FixedArray[Double] {
  if self.log {
    let n = if small { 4 } else { 7 }
    let lo = self.lo.to_double()
    return FixedArray::makei(n + 1, fn(i) {
      lo * @math.pow(self.hi.to_double() / lo, i.to_double() / n.to_double())
    })
  }
  if df <= 0.0 || unit <= 0.0 {
    return []
  }
  let from = self.lo.to_double() * df / unit
  let to = self.hi.to_double() * df / unit
  let count = if small { 5.0 } else if self.w > 650.0 { 11.0 } else { 7.0 }
  let nominal = (to - from) / count
  let scale = @math.pow(10.0, @math.log10(nominal).floor())
  let mut delta = 10.0 * scale
  for v in [1.0, 2.0, 2.5, 5.0, 10.0] {
    if v * scale >= nominal {
      delta = v * scale
      break
    }
  }
  let mut pos = (from / delta - 1.0e-7).ceil() * delta
  let ticks : Array[Double] = []
  while pos <= to + delta * 1.0e-6 && ticks.length() < 26 {
    ticks.push(pos * unit / df)
    pos += delta
  }
  FixedArray::from_array(ticks[:])
}
