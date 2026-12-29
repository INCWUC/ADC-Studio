///|
/// Segments retain both extrema in each screen column. This prevents
/// isolated spikes and missing-code dips disappearing during decimation.
pub(all) struct Span {
  index : Int32
  low : Double
  high : Double
}

///|
pub(all) struct Limits {
  low : Double
  high : Double
}

///|
pub fn extent(data : FixedArray[Double]) -> Limits {
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  for x in data {
    if !x.is_finite() {
      continue
    }
    low = Double::min(low, x)
    high = Double::max(high, x)
  }
  { low, high, }
}

///|
pub fn columns(data : FixedArray[Double], stride : Int32) -> FixedArray[Span] {
  if stride <= 0 || data.length() == 0 {
    return []
  }
  FixedArray::makei(1 + (data.length() - 1) / stride, fn(i) {
    let index = i * stride
    let stop = index + Int32::min(stride, data.length() - index)
    let mut low = @double.infinity
    let mut high = @double.neg_infinity
    for j in index..<stop {
      let v = data[j]
      if !v.is_finite() {
        continue
      }
      low = Double::min(low, v)
      high = Double::max(high, v)
    }
    { index, low, high, }
  })
}

///|
/// Round tick spacing without rounding the domain endpoints themselves.
pub fn ticks(low : Double, high : Double, target : Int32) -> FixedArray[Double] {
  if target <= 0 || target > 10000 {
    return []
  }
  let raw = (high - low) / target.to_double()
  if !raw.is_finite() || raw <= 0.0 {
    if low.is_finite() {
      return [low]
    }
    return []
  }
  let scale = @math.pow(10.0, @math.log10(raw).floor())
  let mut step = scale * 10.0
  for candidate in [1.0, 2.0, 2.5, 5.0, 10.0] {
    if scale * candidate >= raw * 0.84 {
      step = scale * candidate
      break
    }
  }
  let first = (low / step - 1.0e-9).ceil()
  let result : Array[Double] = []
  for i in 0..<(target + 3) {
    let value = (first + i.to_double()) * step
    if value > high + step * 1.0e-9 {
      break
    }
    if value.is_finite() {
      result.push(value)
    }
  }
  FixedArray::from_array(result[:])
}

///|
/// Scale and cursor transforms shared by bar plots and sampled curves.
pub(all) struct Scale {
  n : Int32
  left : Double
  right : Double
  top : Double
  bottom : Double
  low : Double
  high : Double
  start : Double
  end : Double
  bars : Bool
  logarithmic : Bool
}

///|
pub fn Scale::x(self : Scale, index : Double) -> Double {
  let fraction = if self.bars {
    (index + 0.5) / Int32::max(1, self.n).to_double()
  } else {
    index / Int32::max(1, self.n - 1).to_double()
  }
  self.left + (self.right - self.left) * fraction
}

///|
pub fn Scale::y(self : Scale, v : Double) -> Double {
  let range = if self.high == self.low { 1.0 } else { self.high - self.low }
  let pixel = self.bottom - (v - self.low) / range * (self.bottom - self.top)
  Double::min(self.bottom, Double::max(self.top, pixel))
}

///|
/// The first and last bars are inset by half a slot. A line chart
/// instead extends to the endpoints. Invert the correct transform.
pub fn Scale::index_at(self : Scale, pixel : Double) -> Int32 {
  if self.n <= 0 || self.right <= self.left || !pixel.is_finite() {
    return -1
  }
  let frac = Double::max(
    0.0,
    Double::min(1.0, (pixel - self.left) / (self.right - self.left)),
  )
  let value = if self.bars {
    frac * self.n.to_double()
  } else {
    frac * (self.n - 1).to_double() + 0.5
  }
  Int32::min(self.n - 1, value.floor().to_int())
}

///|
pub fn Scale::value(self : Scale, frac : Double) -> Double {
  let v = self.start + (self.end - self.start) * frac
  if self.logarithmic {
    @math.pow(10.0, v)
  } else {
    v
  }
}

///|
pub fn Scale::fractions(
  self : Scale,
  steps : Int32,
  integer : Bool,
  round : (Double) -> Double,
) -> FixedArray[Double] {
  if steps <= 0 || steps > 10000 {
    return []
  }
  let diff = self.end - self.start
  if self.logarithmic && diff >= 2.0 {
    let marks = ticks(
      self.start,
      self.end,
      Int32::min(steps, diff.floor().to_int()),
    )
    return FixedArray::makei(marks.length(), fn(i) {
      (round(marks[i]) - self.start) / diff
    })
  }
  let quantize = integer && self.n > 1
  let count = if quantize { Int32::min(steps, self.n - 1) } else { steps }
  let last = (self.n - 1).to_double()
  FixedArray::makei(count + 1, fn(i) {
    if quantize {
      (i.to_double() * last / count.to_double() + 0.5).floor() / last
    } else {
      i.to_double() / count.to_double()
    }
  })
}

///|
pub(all) struct Tick {
  x : Double
  center : Double
  text : String
}

///|
/// Keep endpoint labels where possible and reserve six pixels between
/// neighbouring labels. The label may move while its grid line stays fixed.
pub fn Scale::labels(
  self : Scale,
  width : Double,
  marks : FixedArray[Double],
  display : (Double) -> String,
) -> FixedArray[Tick] {
  let tick_positions = FixedArray::makei(marks.length(), fn(i) {
    let f = marks[i]
    let x = if self.bars {
      self.x(f * (self.n - 1).to_double())
    } else {
      self.left + (self.right - self.left) * f
    }
    let text = display(self.value(f))
    let half = text.length().to_double() *
      (if width < 450.0 { 3.55 } else { 3.9 })
    let center = Double::min(width - half - 2.0, Double::max(half + 2.0, x))
    let tick : Tick = { x, center, text, }
    (tick, center - half, center + half)
  })
  let out : Array[Tick] = []
  let mut edge = @double.neg_infinity
  let last = tick_positions.length() - 1
  for i in 0..<tick_positions.length() {
    let (tick, left, right) = tick_positions[i]
    if left < edge + 6.0 ||
      (i > 0 && i < last && right + 6.0 > tick_positions[last].1) {
      continue
    }
    edge = right
    out.push(tick)
  }
  FixedArray::from_array(out[:])
}
