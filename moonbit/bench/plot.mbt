///|
/// Coordinates for an arbitrary set of survey observations or design targets.
/// x is the data-domain value in S/s or Hz. y must already be scaled into
/// the display units (mW, fJ/step or dB). Use NaN for missing values.
pub(all) struct Observation {
  x : Double
  y : Double
}

///|
pub(all) struct Mark {
  index : Int32
  cx : Double
  cy : Double
}

///|
pub(all) struct Badge {
  index : Int32
  cx : Double
  cy : Double
  x : Double
  y : Double
}

///|
/// Pixel geometry, including the extrapolated axis functions for crosshairs.
pub(all) struct Plot {
  left : Double
  right : Double
  top : Double
  bottom : Double
  x_step : Int32
  x_ticks : FixedArray[Double]
  y_ticks : FixedArray[Double]
  samples : FixedArray[Mark]
  markers : FixedArray[Mark]
  labels : FixedArray[Badge]
  status : FixedArray[String]
  x : (Double) -> Double
  y : (Double) -> Double
}

///|
/// At the chosen zoom a design can fall beyond the horizontal extent.
/// A missing power measurement must be distinguished from being out of view.
pub(all) struct Viewport {
  width : Double
  height : Double
  log_y : Bool
  zoom : Bool
  factor : Double
  focus : Double
}

///|
/// Search concentric candidate positions in a fixed order. A badge can
/// overlap another badge only as a last resort. Its data point never moves.
fn position(
  markers : Array[Mark],
  left : Double,
  right : Double,
  top : Double,
  bottom : Double,
) -> FixedArray[Badge] {
  let badges : Array[Badge] = []
  for m in markers {
    let mut best = @double.infinity
    let mut bx = 0.0
    let mut by = 0.0
    for r = 26; r <= 150; r = r + 21 {
      let radius = r.to_double()
      if radius > best {
        break
      }
      for i in 0..<24 {
        let angle = (i - 3).to_double() * @math.PI / 12.0
        let s = @math.sin(angle)
        let x = m.cx + radius * @math.cos(angle)
        let y = m.cy + radius * s
        if x < left + 11.0 ||
          x > right - 11.0 ||
          y < top + 11.0 ||
          y > bottom - 11.0 {
          continue
        }
        let clash = badges
          .iter()
          .any(fn(b) { @math.hypot(b.x - x, b.y - y) < 24.0 })
        let covers = markers
          .iter()
          .any(fn(p) { @math.hypot(p.cx - x, p.cy - y) < 21.0 })
        let cost = radius +
          (if clash { 500.0 } else { 0.0 }) +
          (if covers { 220.0 } else { 0.0 }) +
          s.abs() * 2.0
        if cost < best {
          bx = x
          by = y
          best = cost
        }
      }
    }
    badges.push({ index: m.index, cx: m.cx, cy: m.cy, x: bx, y: by, })
  }
  FixedArray::from_array(badges[:])
}

///|
fn padded_ticks(
  low : Double,
  high : Double,
  step : Double,
) -> FixedArray[Double] {
  let count = ((high - low) / step).floor()
  if !count.is_finite() || count < 0.0 || count > 2048.0 {
    return []
  }
  FixedArray::makei(1 + count.to_int(), fn(i) { low + i.to_double() * step })
}

///|
/// Filters only change the highlighted subset. The full survey sets the
/// scale; measurements outside it expand the range. If a zoom window
/// happens to contain no papers, preserve the full survey's y range.
pub fn plot(
  records : FixedArray[Observation],
  targets : FixedArray[Observation],
  view : Viewport,
) -> Plot {
  let log = view.log_y
  let zoom = view.zoom &&
    view.focus > 0.0 &&
    view.focus.is_finite() &&
    view.factor > 1.0 &&
    view.factor.is_finite()
  let center = if zoom { @math.log10(view.focus) } else { 0.0 }
  let radius = if zoom { @math.log10(view.factor) * 1.15 } else { 0.0 }
  fn inside(x : Double) -> Bool {
    !zoom || (x - center).abs() <= radius
  }
  fn valid(y : Double) -> Bool {
    y.is_finite() && (!log || y > 0.0)
  }
  fn transform(y : Double) -> Double {
    if log {
      @math.log10(y)
    } else {
      y
    }
  }
  let mut x_min = @double.infinity
  let mut x_max = -@double.infinity
  let mut y_min = @double.infinity
  let mut y_max = -@double.infinity
  let mut global_min = @double.infinity
  let mut global_max = -@double.infinity
  let visible : Array[Int32] = []
  for i in 0..<records.length() {
    let row = records[i]
    if !(row.x > 0.0 && row.x.is_finite()) {
      continue
    }
    let x = @math.log10(row.x)
    x_min = Double::min(x_min, x)
    x_max = Double::max(x_max, x)
    if !valid(row.y) {
      continue
    }
    let y = transform(row.y)
    global_min = Double::min(global_min, y)
    global_max = Double::max(global_max, y)
    if inside(x) {
      visible.push(i)
      y_min = Double::min(y_min, y)
      y_max = Double::max(y_max, y)
    }
  }
  if visible.is_empty() {
    y_min = global_min
    y_max = global_max
  }
  let status = FixedArray::make(targets.length(), "")
  for i in 0..<targets.length() {
    let t = targets[i]
    let x = @math.log10(t.x)
    if x.is_finite() && !zoom {
      x_min = Double::min(x_min, x)
      x_max = Double::max(x_max, x)
    }
    if !valid(t.y) {
      status[i] = "缺功耗"
    } else if !x.is_finite() || !inside(x) {
      status[i] = "图外"
    } else {
      let y = transform(t.y)
      y_min = Double::min(y_min, y)
      y_max = Double::max(y_max, y)
    }
  }
  if !x_min.is_finite() {
    x_min = 0.0
    x_max = 1.0
  }
  if !y_min.is_finite() {
    y_min = 0.0
    y_max = 1.0
  }
  let unit = if log {
    1.0
  } else {
    Double::max(1.0, ((y_max - y_min) / 6.0 / 5.0).ceil() * 5.0)
  }
  let lo = (y_min / unit).floor() * unit
  let hi = Double::max(lo + unit, (y_max / unit).ceil() * unit)
  let step = if log { Double::max(1.0, ((hi - lo) / 7.0).ceil()) } else { unit }
  let x_lo = if zoom { center - radius } else { x_min.floor() }
  let x_hi = if zoom {
    center + radius
  } else {
    Double::max(x_lo + 1.0, x_max.ceil())
  }
  let left = if view.width < 470.0 { 42.0 } else { 55.0 }
  let right = Double::max(left + 1.0, view.width - 21.0)
  let top = 27.0
  let bottom = Double::max(top + 1.0, view.height - 42.0)
  fn x(v : Double) -> Double {
    let span = (@math.log10(v) - x_lo) / (x_hi - x_lo)
    left + Double::min(1.0, Double::max(0.0, span)) * (right - left)
  }
  fn y(v : Double) -> Double {
    bottom - (v - lo) / (hi - lo) * (bottom - top)
  }
  let x_ticks = if zoom {
    FixedArray::makei(5, fn(i) {
      view.focus * @math.pow(view.factor, (i - 2).to_double() / 2.0)
    })
  } else {
    FixedArray::makei((x_hi - x_lo).to_int() + 1, fn(i) {
      @math.pow(10.0, i.to_double() + x_lo)
    })
  }
  let x_step = if zoom {
    if view.width < 420.0 {
      2
    } else {
      1
    }
  } else {
    let gap = if view.width < 470.0 { 38.0 } else { 48.0 }
    Int32::max(1, ((x_hi - x_lo) * gap / (right - left)).ceil().to_int())
  }
  let y_ticks = padded_ticks(lo, hi, step)
  let samples : FixedArray[Mark] = FixedArray::makei(visible.length(), fn(j) {
    let index = visible[j]
    let r = records[index]
    { index, cx: x(r.x), cy: y(transform(r.y)), }
  })
  let markers : Array[Mark] = []
  for i in 0..<targets.length() {
    let t = targets[i]
    if status[i] == "" {
      markers.push({ index: i, cx: x(t.x), cy: y(transform(t.y)), })
    }
  }
  let labels = if targets.length() > 1 {
    position(markers, left, right, top, bottom)
  } else {
    []
  }
  {
    left,
    right,
    top,
    bottom,
    x_step,
    x_ticks,
    y_ticks,
    samples,
    markers: FixedArray::from_array(markers[:]),
    labels,
    status,
    x,
    y,
  }
}
