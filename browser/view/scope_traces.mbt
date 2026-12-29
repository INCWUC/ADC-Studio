///|
pub(all) struct ScopeSignal {
  id : Int32
  name : String
  unit : String
  bus : Bool
  lane : @wave.Lane
}

///|
pub(all) struct ScopePage {
  source : @r.Opaque
  output : ScopeSignal
  bits : Int32
  fs : Double
  edge : Bool
  start : Int32
  signal : String
  sampling : String
  name : String
  has_file : Bool
  read : ((FixedArray[ScopeSignal]) -> Unit, (String) -> Unit) -> () -> Unit
  demo : () -> Unit
  valid : (Int32, Int32) -> String
  apply : (Int32, Int32, String) -> Unit
}

///|
priv struct TimeFrame {
  window : @wave.Interval
  width : Double
  left : Double
  right : Double
  w : Double
  row : Double
  height : Double
}

///|
fn time_frame(size : Double, window : @wave.Interval, n : Int32) -> TimeFrame {
  let width = Double::max(240.0, size)
  let left = if width < 500.0 { 96.0 } else { 124.0 }
  let right = width - 14.0
  let row = if n <= 2 { 142.0 } else { 92.0 }
  {
    window,
    width,
    left,
    right,
    w: right - left,
    row,
    height: row * n.to_double() + 62.0,
  }
}

///|
fn TimeFrame::x(self : TimeFrame, t : Double) -> Double {
  self.left + self.w * (t - self.window.a) / self.window.span()
}

///|
fn TimeFrame::at(self : TimeFrame, px : Double) -> Double {
  self.window.a + self.window.span() * clamp((px - self.left) / self.w, 0, 1)
}

///|
fn TimeFrame::visible(self : TimeFrame, t : Double) -> Bool {
  t >= self.window.a && t <= self.window.b
}

///|
/// When labels overlap, separate the tabs while keeping both vertical
/// lines on their true coordinates, even when B precedes A.
fn TimeFrame::tabs(self : TimeFrame, ab : @wave.Interval) -> FixedArray[Double] {
  let tabs : FixedArray[Double] = [self.x(ab.a), self.x(ab.b)]
  if self.visible(ab.a) &&
    self.visible(ab.b) &&
    (tabs[1] - tabs[0]).abs() < 24.0 {
    let mid = clamp(
      (tabs[0] + tabs[1]) / 2.0,
      self.left + 12.0,
      self.right - 12.0,
    )
    let first = if ab.a <= ab.b { 0 } else { 1 }
    tabs[first] = mid - 12.0
    tabs[1 - first] = mid + 12.0
  }
  tabs
}

///|
fn scope_time(t : Double) -> String {
  if t.is_finite() {
    @format.time_label(t, 3)
  } else {
    "—"
  }
}

///|
fn bus_reading(v : Double, bus : Bool, base : Int32, bits : Int32) -> String {
  if !v.is_finite() {
    return "—"
  }
  if bus && base != 10 {
    if @wave.bus_text(v, base, Int32::max(1, bits)) is Some(text) {
      return text
    }
  }
  compact(v, digits=5)
}

///|
fn trace_color(i : Int32, dark : Bool) -> String {
  let colors = if dark {
    ["#73abff", "#37dec0", "#ffc273", "#c4a2ff", "#ff8fab", "#aade64"]
  } else {
    ["#235dce", "#00796c", "#9c5403", "#7541c9", "#b62f61", "#427222"]
  }
  colors[i % 6]
}

///|
fn lane_caption(
  frame : TimeFrame,
  channel : ScopeSignal,
  top : Double,
  color : String,
) -> @r.Node {
  let name = channel.name
  let mut label = name
  if name.length().to_double() > frame.left / 9.0 {
    for part in name.split("/") {
      label = if part.length() > 0 { part.to_owned() } else { name }
    }
  }
  let p = cls("lane-label")
    .set("title", name + " · " + channel.unit)
    .set("style", attrs().set("color", color))
  let content = h("div", p, [
    wrap("strong", [h("bdi", attrs().set("dir", "ltr"), [txt(label)])]),
    plain("span", channel.unit),
  ])
  h(
    "foreignObject",
    at(8, top + frame.row / 2.0 - 18.0)
    .set("width", frame.left - 16.0)
    .set("height", 36),
    [content],
  )
}

///|
fn scope_trace(
  f : TimeFrame,
  channel : ScopeSignal,
  i : Int32,
  bits : Int32,
  base : Int32,
  dark : Bool,
) -> @r.Node {
  let l = channel.lane
  let idx = @wave.display_indices(l, f.window.a, f.window.b, f.w)
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  for j in idx {
    let v = l.v[j]
    if v.is_finite() {
      low = Double::min(low, v)
      high = Double::max(high, v)
    }
  }
  if !low.is_finite() {
    low = 0.0
    high = 0.0
  }
  let top = 29.0 + f.row * i.to_double()
  let path = StringBuilder()
  let mut ongoing = false
  let dots : Array[@r.Node] = []
  for j in idx {
    let value = l.v[j]
    if !value.is_finite() {
      ongoing = false
      continue
    }
    let x = clamp(f.x(l.time(j)), -10000.0, f.width + 10000.0)
    let ratio = if low == high { 0.5 } else { (value - low) / (high - low) }
    let y = top + f.row - 18.0 - (f.row - 36.0) * ratio
    let hold = ongoing && l.hold
    path.write_char(if !ongoing { 'M' } else if hold { 'H' } else { 'L' })
    path.write_string(compact(x, digits=2))
    path.write_char(if hold { 'V' } else { ' ' })
    path.write_string(compact(y, digits=2))
    ongoing = true
    if i == 0 && idx.length() < 250 {
      dots.push(dot(x, y, 2.7, attrs().set("key", j)))
    }
    if channel.bus && idx.length() < 50 && j + 1 < l.v.length() {
      let next = f.x(l.time(j + 1))
      let text = bus_reading(value, true, base, bits)
      if next - x > (text.length() * 7 + 4).to_double() &&
        x >= f.left - 1.0 &&
        next <= f.right + 1.0 {
        dots.push(
          label_at(
            text,
            at((next + x) / 2.0, y - 5.0)
            .set("textAnchor", "middle")
            .set("key", "v" + j.to_string()),
          ),
        )
      }
    }
  }
  let color = trace_color(i, dark)
  let stroke = attrs()
    .set("stroke", color)
    .set("strokeWidth", 1.5)
    .set("strokeLinejoin", "round")
    .set("fill", "none")
  let clipped = h(
    "g",
    attrs().set("clipPath", "url(#adc-clip)").set("fill", color),
    [
      svg_path(path.to_string(), stroke),
      @r.fragment(FixedArray::from_array(dots[:])),
    ],
  )
  h("g", attrs().set("key", channel.id), [
    svg_line(0, top + f.row, f.width, top + f.row, cls("scope-grid")),
    lane_caption(f, channel, top, color),
    axis_text(compact(high), f.left - 6.0, top + 14.0, "end"),
    axis_text(compact(low), f.left - 6.0, top + f.row - 8.0, "end"),
    clipped,
  ])
}

///|
fn time_grid(f : TimeFrame, output : @wave.Lane, marks : Bool) -> @r.Node {
  let grid = Int32::max(
    if f.w < 200.0 {
      1
    } else {
      2
    },
    (f.w / 106.0).floor().to_int(),
  )
  let times = FixedArray::makei(grid + 1, fn(j) {
    let x = f.left + j.to_double() * f.w / grid.to_double()
    let t = f.window.a + f.window.span() * j.to_double() / grid.to_double()
    h("g", attrs().set("key", j), [
      svg_line(x, 24, x, f.height - 31.0, cls("scope-grid")),
      axis_text(
        scope_time(t),
        x,
        f.height - 10.0,
        if j == grid {
          "end"
        } else {
          "middle"
        },
      ),
    ])
  })
  let j0 = output.lower(f.window.a, false)
  let j1 = output.lower(f.window.b, true)
  let mark_count = if marks && j1 - j0 <= 80 {
    Int32::max(0, j1 - j0)
  } else {
    0
  }
  let ticks = FixedArray::makei(mark_count, fn(i) {
    let x = f.x(output.time(j0 + i))
    let p = attrs()
      .set("key", i)
      .set("stroke", "#15ba9e")
      .set("strokeOpacity", ".54")
      .set("strokeDasharray", "3 4")
    svg_line(x, 24, x, f.height - 31.0, p)
  })
  let clip = h("clipPath", attrs().set("id", "adc-clip"), [
    box(f.w, f.height, at(f.left, 0)),
  ])
  @r.fragment([wrap("defs", [clip]), @r.fragment(times), @r.fragment(ticks)])
}

///|
fn scope_pins(
  f : TimeFrame,
  ab : @wave.Interval,
  band : @wave.Interval?,
) -> @r.Node {
  let tabs = f.tabs(ab)
  let pins = FixedArray::makei(2, fn(i) {
    let v = if i == 0 { ab.a } else { ab.b }
    if !f.visible(v) {
      return @r.empty()
    }
    let color = if i == 0 { "#538aff" } else { "#f59a3c" }
    let x = f.x(v)
    let shift = decimal(tabs[i] - x)
    let p = attrs()
      .set("key", i)
      .set("transform", "translate(" + decimal(x) + ",0)")
      .set("fill", color)
    let d = "M" + shift + " 23 L0 30 V" + decimal(f.height - 31.0)
    let tab = attrs()
      .set("data-cursor", i)
      .set("transform", "translate(" + shift + ",0)")
    let label = attrs()
      .set("fill", "#07182f")
      .set("fontWeight", 720)
      .set("textAnchor", "middle")
      .set("y", 17)
    h("g", p, [
      svg_path(
        d,
        attrs().set("fill", "none").set("stroke", color).set("strokeWidth", 1.4),
      ),
      h("g", tab, [
        box(20, 20, at(-10, 3).set("rx", 5)),
        label_at(if i == 0 { "A" } else { "B" }, label),
      ]),
    ])
  })
  let shading = match band {
    None => @r.empty()
    Some(span) =>
      box(
        (f.x(span.a) - f.x(span.b)).abs(),
        f.height - 55.0,
        at(f.x(span.ordered().a), 24)
        .set("fill", "#4288ff")
        .set("opacity", 0.23),
      )
  }
  @r.fragment([@r.fragment(pins), shading])
}
