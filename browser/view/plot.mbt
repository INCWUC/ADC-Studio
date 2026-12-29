///|
pub(all) struct Series {
  label : String
  y : FixedArray[Double]
  color : String
}

///|
pub(all) struct Chart {
  lines : FixedArray[Series]
  xLabel : String
  yLabel : String
  x0 : Double
  x1 : Double
  min : Double
  max : Double
  bars : Bool
  points : Bool
  step : Bool
  log : Bool
  integerTicks : Bool
  unit : String
  digits : Int32
  selected : Int32
  onSelect : ((Int32) -> Unit)?
}

///|
#export_name("plotColors")
pub fn plot_colors() -> FixedArray[String] {
  FixedArray::makei(8, series_color)
}

///|
#export_name("extent")
pub fn extent(y : FixedArray[Double]) -> @plot.Limits {
  @plot.extent(y)
}

///|
#export_name("measureElement")
pub fn measure_element() -> @r.Measured {
  @r.use_size()
}

///|
fn stroke(series : Series, i : Int32) -> String {
  if series.color == "" {
    series_color(i)
  } else {
    series.color
  }
}

///|
fn pretty(v : Double) -> String {
  if v.abs() < 1.0e-14 {
    return "0"
  }
  if v.abs() >= 1.0e5 || v.abs() < 0.0001 {
    return @format.scientific(v, 1)
  }
  @format.decimal(@format.significant(v, 5))
}

///|
fn scale_for(o : Chart, w : Double, h : Double) -> @plot.Scale {
  let sm = w < 450.0
  let n = o.lines[0].y.length()
  let mut lo = @double.infinity
  let mut hi = @double.neg_infinity
  for line in o.lines {
    let lim = @plot.extent(line.y)
    lo = Double::min(lo, lim.low)
    hi = Double::max(hi, lim.high)
  }
  if !lo.is_finite() {
    lo = 0.0
    hi = 1.0
  }
  let pad = (if hi != lo {
      hi - lo
    } else if hi != 0.0 {
      hi.abs()
    } else {
      1.0
    }) *
    0.1
  let low = if o.min.is_finite() {
    o.min
  } else {
    (if o.bars { Double::min(0.0, lo) } else { lo }) - pad
  }
  let high = if o.max.is_finite() {
    o.max
  } else {
    (if o.bars { Double::max(0.0, hi) } else { hi }) + pad
  }
  {
    n,
    left: if sm {
      49.0
    } else {
      62.0
    },
    right: w - (if sm { 14.0 } else { 22.0 }),
    top: 29,
    bottom: h - 48.0,
    low,
    high,
    start: o.x0,
    end: if o.x1.is_finite() {
      o.x1
    } else {
      (n - 1).to_double()
    },
    bars: o.bars,
    logarithmic: o.log,
  }
}

///|
fn axis_text(text : String, x : Double, y : Double, anchor : String) -> @r.Node {
  let p = attrs().set("x", x).set("y", y)
  if anchor != "" {
    ignore(p.set("textAnchor", anchor))
  }
  h("text", p, [txt(text)])
}

///|
fn svg_path(d : String, style : @r.Props) -> @r.Node {
  h("path", style.set("d", d), [])
}

///|
fn vertical_at(g : @plot.Scale, x : Double) -> String {
  "M" +
  @format.decimal(x) +
  " " +
  @format.decimal(g.top) +
  "V" +
  @format.decimal(g.bottom)
}

///|
fn horizontal_at(g : @plot.Scale, y : Double) -> String {
  "M" +
  @format.decimal(g.left) +
  " " +
  @format.decimal(y) +
  "H" +
  @format.decimal(g.right)
}

///|
fn plot_axes(o : Chart, g : @plot.Scale, w : Double, hgt : Double) -> @r.Node {
  let target = Int32::max(
    3,
    Int32::min(7, ((g.bottom - g.top) / 40.0).floor().to_int()),
  )
  let marks = @plot.ticks(g.low, g.high, target)
  let vertical = FixedArray::makei(marks.length(), fn(i) {
    let v = @format.significant(marks[i], 10)
    let y = g.y(v)
    let p = attrs()
      .set("stroke", "var(--grid)")
      .set("strokeDasharray", if v == 0.0 { "" } else { "3 4" })
    h("g", attrs().set("key", i), [
      svg_path(horizontal_at(g, y), p),
      axis_text(pretty(v), g.left - 8.0, y + 4.0, "end"),
    ])
  })
  let gap = if w < 450.0 { 63.0 } else { 83.0 }
  let steps = Int32::min(
    8,
    Int32::max(2, ((g.right - g.left) / gap).floor().to_int()),
  )
  let parts = g.fractions(steps, o.integerTicks, fn(v) {
    @format.significant(v, 10)
  })
  let axis = g.labels(w, parts, fn(v) { pretty(@format.significant(v, 4)) })
  let baseline = FixedArray::makei(axis.length(), fn(i) {
    let mark = axis[i]
    let p = attrs()
      .set("stroke", "var(--grid)")
      .set("opacity", ".7")
      .set("strokeDasharray", "3 4")
    h("g", attrs().set("key", i), [
      svg_path(vertical_at(g, mark.x), p),
      axis_text(mark.text, mark.center, g.bottom + 20.0, "middle"),
    ])
  })
  let zero = if g.high > 0.0 && g.low < 0.0 {
    svg_path(
      horizontal_at(g, g.y(0.0)),
      attrs().set("stroke", "var(--edge-hover)").set("strokeWidth", ".8"),
    )
  } else {
    @r.empty()
  }
  @r.fragment([
    axis_text(o.yLabel, g.left, 13, ""),
    @r.fragment(vertical),
    @r.fragment(baseline),
    zero,
    axis_text(o.xLabel, (g.right + g.left) / 2.0, hgt - 3.0, "middle"),
  ])
}

///|
fn marker(
  cx : Double,
  cy : Double,
  r : Double,
  color : String,
  key : Int32,
) -> @r.Node {
  h(
    "circle",
    attrs()
    .set("key", key)
    .set("cx", cx)
    .set("cy", cy)
    .set("r", r)
    .set("stroke", "var(--paper)")
    .set("strokeWidth", "1.5")
    .set("fill", color),
    [],
  )
}

///|
/// Keep local extrema within each pixel group. Non-finite intervals split
/// the path instead of drawing through a missing measurement.
fn series_plot(
  o : Chart,
  g : @plot.Scale,
  line : Series,
  j : Int32,
  id : String,
) -> @r.Node {
  let color = stroke(line, j)
  let span = g.right - g.left
  let dx = Int32::max(
    1,
    (g.n.to_double() / Double::max(1.0, span * 1.4)).floor().to_int(),
  )
  let path = StringBuilder()
  let mut connected = false
  let mut gap = false
  for bin in @plot.columns(line.y, dx) {
    if !bin.low.is_finite() {
      connected = false
      gap = true
      continue
    }
    let x = @format.metric(g.x(bin.index.to_double()), 2)
    if g.bars {
      let a = @format.metric(g.y(Double::min(bin.low, 0.0)), 2)
      let b = @format.metric(g.y(Double::max(bin.high, 0.0)), 2)
      path.write_string("M" + x + " " + a + "V" + b)
    } else {
      let y = @format.metric(g.y(bin.high), 2)
      if !connected {
        path.write_string("M" + x + " " + y)
      } else if o.step {
        path.write_string("H" + x + "V" + y)
      } else {
        path.write_string("L" + x + " " + y)
      }
      if bin.low != bin.high {
        path.write_string("V" + @format.metric(g.y(bin.low), 2))
      }
      connected = true
    }
  }
  let d = path.to_string()
  let shade = if !g.bars && o.lines.length() == 1 && !gap && d != "" {
    let fill = d +
      "L" +
      @format.decimal(g.right) +
      " " +
      @format.decimal(g.bottom) +
      "H" +
      @format.decimal(g.left) +
      "Z"
    svg_path(fill, attrs().set("fill", "url(#" + id + ")"))
  } else {
    @r.empty()
  }
  let width = if g.bars {
    Double::max(0.9, span / g.n.to_double() * 0.8)
  } else if g.n > 1500 {
    1.05
  } else {
    2.2
  }
  let border = attrs()
    .set("fill", "none")
    .set("stroke", color)
    .set("strokeWidth", width)
    .set("strokeLinejoin", "round")
  let dots = if o.points && g.n <= 140 {
    @r.fragment(
      FixedArray::makei(line.y.length(), fn(i) {
        if !line.y[i].is_finite() {
          return @r.empty()
        }
        marker(
          g.x(i.to_double()),
          g.y(line.y[i]),
          if g.n > 65 {
            2.0
          } else {
            3.5
          },
          color,
          i,
        )
      }),
    )
  } else {
    @r.empty()
  }
  h("g", attrs().set("key", j), [shade, svg_path(d, border), dots])
}

///|
fn plot_cursor(o : Chart, g : @plot.Scale, index : Int32) -> @r.Node {
  let x = g.x(index.to_double())
  let path = svg_path(
    vertical_at(g, x),
    attrs().set("stroke", "var(--muted)").set("strokeDasharray", "4 4"),
  )
  let dots = FixedArray::makei(o.lines.length(), fn(j) {
    let line = o.lines[j]
    if line.y.length() <= index || !line.y[index].is_finite() {
      return @r.empty()
    }
    marker(x, g.y(line.y[index]), 4, stroke(line, j), j)
  })
  h("g", attrs().set("pointerEvents", "none"), [path, @r.fragment(dots)])
}

///|
fn legend(line : Series, j : Int32, detail : @r.Node) -> @r.Node {
  let swatch = h(
    "i",
    attrs().set("style", attrs().set("background", stroke(line, j))),
    [],
  )
  h("span", attrs().set("key", j), [swatch, txt(line.label), detail])
}

///|
fn plot_read(o : Chart, g : @plot.Scale, index : Int32, w : Double) -> @r.Node {
  let x = g.x(index.to_double())
  let pos = if x > w * 0.5 {
    attrs().set("right", w - x + 10.0)
  } else {
    attrs().set("left", x + 10.0)
  }
  let value = g.value(index.to_double() / Int32::max(1, g.n - 1).to_double())
  let rows = FixedArray::makei(o.lines.length(), fn(j) {
    let line = o.lines[j]
    let v = if index < line.y.length() {
      @format.short(line.y[index], o.digits)
    } else {
      "—"
    }
    legend(line, j, plain("strong", v + " " + o.unit))
  })
  h("div", cls("plot-read").set("style", pos), [
    plain("b", o.xLabel + "　" + pretty(value)),
    @r.fragment(rows),
  ])
}

///|
#export_name("plot")
pub fn plot(o : Chart) -> @r.Node {
  let measured = @r.use_size()
  let uid = @r.use_id()
  let (ix, hover) = @r.use_state(-1)
  if o.lines.length() == 0 || o.lines[0].y.length() == 0 {
    return div("plot", [])
  }
  let w = if measured.size.width > 0.0 { measured.size.width } else { 680.0 }
  let ht = if measured.size.height > 0.0 { measured.size.height } else { 320.0 }
  let g = scale_for(o, w, ht)
  fn pointer(e : @r.Event) -> Int32 {
    g.index_at(e.client_x() - e.box().left)
  }
  let aria = o.lines.iter().map(fn(line) { line.label }).join(" / ")
  let props = attrs()
    .set("viewBox", "0 0 " + @format.decimal(w) + " " + @format.decimal(ht))
    .set("role", "img")
    .set("aria-label", aria)
    .set("fill", "var(--muted)")
    .set("fontSize", if w < 450.0 { 10.5 } else { 11.5 })
    .set("onPointerMove", fn(e : @r.Event) { hover(pointer(e)) })
    .set("onPointerLeave", fn() { hover(-1) })
    .set("onPointerDown", fn(e : @r.Event) {
      let index = pointer(e)
      hover(index)
      if index >= 0 && o.onSelect is Some(pick) {
        pick(index)
      }
    })
  let color = stroke(o.lines[0], 0)
  let gradient = h(
    "linearGradient",
    attrs().set("id", uid).set("x2", "0").set("y2", "1"),
    [
      h("stop", attrs().set("stopColor", color).set("stopOpacity", ".18"), []),
      h(
        "stop",
        attrs()
        .set("offset", "1")
        .set("stopColor", color)
        .set("stopOpacity", ".01"),
        [],
      ),
    ],
  )
  let paths = FixedArray::makei(o.lines.length(), fn(j) {
    series_plot(o, g, o.lines[j], j, uid)
  })
  let keys = FixedArray::makei(o.lines.length(), fn(j) {
    legend(o.lines[j], j, @r.empty())
  })
  let selected = if o.selected >= 0 && o.selected < g.n {
    svg_path(
      vertical_at(g, g.x(o.selected.to_double())),
      attrs()
      .set("stroke", "var(--accent)")
      .set("opacity", ".65")
      .set("strokeWidth", "1.5"),
    )
  } else {
    @r.empty()
  }
  let active = ix >= 0 && ix < g.n
  let svg = h("svg", props, [
    wrap("defs", [gradient]),
    plot_axes(o, g, w, ht),
    @r.fragment(paths),
    selected,
    if active {
      plot_cursor(o, g, ix)
    } else {
      @r.empty()
    },
  ])
  @r.fragment([
    h("div", cls("plot").set("ref", measured.node), [
      svg,
      if active {
        plot_read(o, g, ix, w)
      } else {
        @r.empty()
      },
    ]),
    div("plot-keys", keys),
  ])
}

///|
fn line_data(
  label : String,
  data : FixedArray[Double],
  color~ : String = "",
) -> Series {
  { label, y: data, color, }
}

///|
/// Render as a child component. A chart owns its resize observer and
/// pointer state independently of the tool that computes the series.
fn graph(
  lines : FixedArray[Series],
  xLabel : String,
  yLabel : String,
  x0~ : Double = 0,
  x1~ : Double = @double.not_a_number,
  min~ : Double = @double.not_a_number,
  max~ : Double = @double.not_a_number,
  bars~ : Bool = false,
  points~ : Bool = false,
  step~ : Bool = false,
  log~ : Bool = false,
  integerTicks~ : Bool = false,
  unit~ : String = "",
  digits~ : Int32 = 4,
  selected~ : Int32 = -1,
  onSelect? : (Int32) -> Unit,
) -> @r.Node {
  let chart : Chart = {
    lines,
    xLabel,
    yLabel,
    x0,
    x1,
    min,
    max,
    bars,
    points,
    step,
    log,
    integerTicks,
    unit,
    digits,
    selected,
    onSelect,
  }
  @r.render(plot, chart)
}
