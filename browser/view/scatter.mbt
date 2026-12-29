///|
pub(all) struct LinkedPaper {
  id : String
}

///|
pub(all) struct Paper {
  id : String
  authors : String
  doi : String
  article : LinkedPaper?
  text : String
  osr : SurveyValue
  lf : SurveyValue
  sndr : SurveyValue
  power : SurveyValue
  schreier : SurveyValue
  walden : SurveyValue
  index : Int32
  year : Int32
  venue : String
  arch : String
  title : String
  fs : Double
  bw : Double
  tags : FixedArray[String]
}

///|
pub(all) struct SurveyDot {
  p : Paper
  cx : Double
  cy : Double
}

///|
pub(all) struct Axes {
  dots : FixedArray[SurveyDot]
  log : Bool
  left : Double
  right : Double
  top : Double
  bottom : Double
  xTicks : FixedArray[Double]
  yTicks : FixedArray[Double]
  xStep : Int32
  markers : FixedArray[@bench.Mark]
  labels : FixedArray[@bench.Badge]
  status : FixedArray[String]
  x : (Double) -> Double
  y : (Double) -> Double
  value : (Paper) -> Double
}

///|
pub(all) struct SeriesMap {
  list : FixedArray[Paper]
  total : Int32
  active : FixedArray[String]
  speed : @bench.Interval
  bandwidth : @bench.Interval
  points : FixedArray[@bench.DesignPoint]
  reference : Int32
  focus : @r.Opaque
  factor : Double
  peers : Int32
  axes : FixedArray[OptionItem]
  colors : FixedArray[String]
  families : FixedArray[Family]
  token : @r.Opaque
  style : (String, String, Double, Double) -> Axes
  export_file : (String, String, String, Bool) -> Unit
  edit : () -> Unit
  add : () -> Unit
  select : (Int32) -> Unit
  strip : (String, FixedArray[String]) -> @r.Node
  summary : (String) -> @r.Node
  show : (Paper) -> Unit
}

///|
priv struct PlotLayer {
  lit : Array[SurveyDot]
  dots : @r.Node
}

///|
fn survey_dots(
  io : SeriesMap,
  dots : FixedArray[SurveyDot],
  filtered : Bool,
  small : Bool,
  hover : (SurveyDot?) -> Unit,
) -> PlotLayer {
  let matches : Map[Int32, Bool] = Map([])
  for row in io.list {
    matches[row.index] = true
  }
  let lit : Array[SurveyDot] = []
  let muted : Array[SurveyDot] = []
  for point in dots {
    if matches.contains(point.p.index) {
      lit.push(point)
    } else {
      muted.push(point)
    }
  }
  let palette : Map[String, String] = Map([])
  for family in io.families {
    palette[family.name] = family.ink
  }
  fn ink(p : Paper) -> String {
    for tag in p.tags {
      if io.active.iter().any(fn(k) { k == tag }) {
        return palette.get_or_default(tag, "var(--quiet)")
      }
    }
    palette.get_or_default(p.tags[0], "var(--quiet)")
  }
  let highlighted = if filtered && lit.length() <= 50 {
    let style = attrs()
      .set("pointerEvents", "none")
      .set("fill", "none")
      .set("strokeWidth", "1.5")
      .set("opacity", ".55")
    h(
      "g",
      style,
      FixedArray::makei(lit.length(), fn(i) {
        let item = lit[i]
        let border = attrs().set("key", item.p.index).set("stroke", ink(item.p))
        dot(item.cx, item.cy, if small { 7.0 } else { 9.0 }, border)
      }),
    )
  } else {
    @r.empty()
  }
  fn layer(rows : Array[SurveyDot], enabled : Bool) -> @r.Node {
    let highlight = filtered && enabled
    let extra = if !highlight {
      0.0
    } else if rows.length() < 50 {
      1.5
    } else {
      0.5
    }
    let radius = if enabled {
      (if small { 3.3 } else { 4.2 }) + extra
    } else if small {
      2.3
    } else {
      3.1
    }
    let style = cls(if enabled { "map-lit" } else { "map-muted" })
      .set("stroke", if enabled { "var(--paper)" } else { "none" })
      .set("strokeWidth", if highlight { 1.1 } else { 0.7 })
      .set("pointerEvents", if enabled { "auto" } else { "none" })
    if !enabled {
      ignore(style.set("fill", "var(--quiet)"))
    }
    h(
      "g",
      style,
      FixedArray::makei(rows.length(), fn(i) {
        let item = rows[i]
        let p = item.p
        let props = attrs().set("key", p.index).set("data-record", p.index)
        if enabled {
          ignore(
            props
            .set("fill", ink(p))
            .set("onMouseEnter", fn() { hover(Some(item)) })
            .set("onMouseLeave", fn() { hover(None) })
            .set("onClick", fn() {
              hover(None)
              (io.show)(p)
            }),
          )
        }
        dot(item.cx, item.cy, radius, props)
      }),
    )
  }
  let dots = @r.fragment([layer(muted, false), highlighted, layer(lit, true)])
  { lit, dots, }
}

///|
fn scale_label(v : Double) -> String {
  if v < 1.0 || v >= 1.0e15 {
    return @format.scientific(v, 2).replace(old="e+", new="e")
  }
  let k = Int32::min(4, (@math.log10(v) / 3.0 + 1.0e-12).floor().to_int())
  let suffix = ["", " k", " M", " G", " T"]
  decimal(@format.significant(v / @math.pow(1000.0, k.to_double()), 4)) +
  suffix[k]
}

///|
fn survey_axes(
  g : Axes,
  dimension : String,
  caption : String,
  height : Double,
  band : @bench.Interval,
  invalid : Bool,
) -> @r.Node {
  let left = decimal(g.left)
  let top = decimal(g.top)
  let bottom = decimal(g.bottom)
  let right = decimal(g.right)
  let horizontal = FixedArray::makei(g.xTicks.length(), fn(i) {
    let t = g.xTicks[i]
    let x = (g.x)(t)
    let line = svg_path(
      "M" + decimal(x) + " " + top + "V" + bottom,
      attrs()
      .set("stroke", "var(--grid)")
      .set("opacity", ".8")
      .set("strokeDasharray", "4 4"),
    )
    let mark = if i % g.xStep == 0 {
      axis_text(scale_label(t), x, g.bottom + 19.0, "middle")
    } else {
      @r.empty()
    }
    h("g", attrs().set("key", i), [line, mark])
  })
  let vertical = FixedArray::makei(g.yTicks.length(), fn(i) {
    let t = g.yTicks[i]
    let y = (g.y)(t)
    let label = (if g.log { "1e" } else { "" }) + decimal(t)
    let line = svg_path(
      "M" + left + " " + decimal(y) + "H" + right,
      attrs().set("stroke", "var(--grid)").set("strokeDasharray", "4 4"),
    )
    h("g", attrs().set("key", i), [
      line,
      axis_text(label, g.left - 9.0, y + 4.0, "end"),
    ])
  })
  let x_label = if dimension == "bw" {
    "信号带宽 (Hz · 对数)"
  } else {
    "采样速度 (S/s · 对数)"
  }
  let shade = if band.active &&
    !invalid &&
    g.xTicks.length() > 0 &&
    band.high >= g.xTicks[0] &&
    band.low <= g.xTicks[g.xTicks.length() - 1] {
    let start = (g.x)(band.low)
    let stop = (g.x)(band.high)
    let d = "M" +
      decimal(start) +
      " " +
      top +
      "V" +
      bottom +
      "M" +
      decimal(stop) +
      " " +
      top +
      "V" +
      bottom
    h("g", cls("map-band").set("fill", "var(--accent)"), [
      box(
        stop - start,
        g.bottom - g.top,
        at(start, g.top).set("opacity", ".08"),
      ),
      svg_path(
        d,
        attrs()
        .set("stroke", "var(--accent)")
        .set("opacity", ".65")
        .set("strokeDasharray", "4 3"),
      ),
    ])
  } else {
    @r.empty()
  }
  @r.fragment([
    axis_text(caption, g.left, 11, ""),
    @r.fragment(horizontal),
    @r.fragment(vertical),
    axis_text(x_label, (g.right + g.left) / 2.0, height - 2.0, "middle"),
    shade,
  ])
}

///|
fn design_markers(io : SeriesMap, g : Axes) -> @r.Node {
  let diamond = "M0 -10L10 0L0 10L-10 0Z"
  let guides = if g.labels.length() > 0 {
    h(
      "g",
      attrs().set("pointerEvents", "none"),
      FixedArray::makei(g.labels.length(), fn(i) {
        let v = g.labels[i]
        svg_line(
          v.cx,
          v.cy,
          v.x,
          v.y,
          attrs()
          .set("key", i)
          .set("stroke", "var(--secondary)")
          .set("strokeWidth", "1.15"),
        )
      }),
    )
  } else {
    @r.empty()
  }
  let mut reference = @r.empty()
  let alternatives : Array[@r.Node] = []
  for marker in g.markers {
    let trans = translate(marker.cx, marker.cy)
    if marker.index == io.reference {
      let name = io.points[marker.index].name
      let props = cls("map-target")
        .set("pointerEvents", "none")
        .set("transform", trans)
        .set("aria-label", "设计点 " + name)
      let d = "M" +
        decimal(g.left - marker.cx) +
        " 0H0V" +
        decimal(g.bottom - marker.cy)
      reference = h("g", props, [
        svg_path(
          d,
          attrs()
          .set("stroke", "var(--orange)")
          .set("strokeDasharray", "5 4")
          .set("opacity", ".85")
          .set("fill", "none"),
        ),
        svg_path(
          diamond,
          attrs()
          .set("fill", "var(--trace-orange)")
          .set("stroke", "var(--paper)")
          .set("strokeWidth", 4),
        ),
        svg_path(
          diamond,
          attrs()
          .set("fill", "none")
          .set("stroke", "var(--orange)")
          .set("strokeWidth", "1.5"),
        ),
        h("circle", attrs().set("r", 3).set("fill", "var(--ink)"), []),
      ])
    } else {
      let props = cls("map-alternative")
        .set("pointerEvents", "none")
        .set("transform", trans)
        .set("key", marker.index)
      let pen = attrs()
        .set("transform", "scale(.77)")
        .set("fill", io.colors[marker.index])
        .set("stroke", "var(--ink)")
        .set("strokeWidth", "1.8")
      alternatives.push(h("g", props, [svg_path(diamond, pen)]))
    }
  }
  let badges = FixedArray::makei(g.labels.length(), fn(i) {
    let m = g.labels[i]
    let k = m.index
    let chosen = k == io.reference
    let mark = design_letter(k)
    let p = cls("point-badge")
      .set("key", k)
      .set("data-design", mark)
      .set("transform", translate(m.x, m.y))
      .set("onClick", fn() { (io.select)(k) })
    let ink = attrs()
      .set("r", 10)
      .set("fill", io.colors[k])
      .set(
        "stroke",
        if chosen {
          "var(--trace-orange)"
        } else {
          "var(--paper)"
        },
      )
      .set("strokeWidth", if chosen { 2.5 } else { 1.3 })
    let label = attrs()
      .set("y", 4)
      .set("fontSize", "11.5")
      .set("fontWeight", 700)
      .set("fill", "white")
      .set("textAnchor", "middle")
    h("g", p, [
      plain("title", mark + " · " + io.points[k].name),
      h("circle", ink, []),
      label_at(mark, label),
    ])
  })
  @r.fragment([
    guides,
    @r.fragment(FixedArray::from_array(alternatives[:])),
    reference,
    @r.fragment(badges),
  ])
}

///|
fn survey_hover(
  g : Axes,
  d : SurveyDot,
  axis : String,
  w : Double,
  hgt : Double,
) -> (@r.Node, @r.Node) {
  let (x, y) = (d.cx, d.cy)
  let path = "M" +
    decimal(g.left) +
    " " +
    decimal(y) +
    "H" +
    decimal(x) +
    "V" +
    decimal(g.bottom)
  let pen = attrs()
    .set("fill", "none")
    .set("stroke", "var(--muted)")
    .set("opacity", ".8")
    .set("strokeDasharray", "4 4")
  let cross = h("g", attrs().set("pointerEvents", "none"), [
    svg_path(path, pen),
    dot(
      x,
      y,
      8,
      attrs()
      .set("stroke", "var(--ink)")
      .set("strokeWidth", "1.5")
      .set("fill", "none"),
    ),
  ])
  let margins = attrs().set(
    "left",
    clamp(x - 130.0, 0, Double::max(w - 260.0, 0.0)),
  )
  if y < hgt / 2.0 {
    ignore(margins.set("top", y + 12.0))
  } else {
    ignore(margins.set("bottom", hgt - y + 12.0))
  }
  let p = d.p
  let reading = axis + "　" + @format.concise((g.value)(p))
  let tooltip = h("div", cls("scatter-tip").set("style", margins), [
    plain("strong", p.year.to_string() + " " + p.venue + " · " + p.arch),
    plain("span", p.title),
    plain(
      "b",
      "采样 " + @format.rate(p.fs) + "　·　带宽 " + frequency(p.bw),
    ),
    plain("b", reading),
  ])
  (cross, tooltip)
}

///|
priv struct SurveyStatus {
  invalid : Bool
  filtered : Bool
  name : String
  lit : Int32
  locations : Bool
}

///|
fn map_count(io : SeriesMap, state : SurveyStatus) -> @r.Node {
  let total = io.list.length()
  let missing = total - state.lit
  let labels = if missing > 0 {
    let text = missing.to_string() + " 条缺少"
    let label = text +
      (if state.name == "功耗" { "" } else { " " }) +
      state.name
    h("span", cls("metric-missing").set("title", text + state.name), [
      plain("i", "缺 " + missing.to_string() + " 条"),
      plain("span", label),
    ])
  } else {
    @r.empty()
  }
  h("div", cls("map-stats").set("role", "status"), [
    wrap("span", [txt("匹配 "), plain("b", total.to_string()), txt(" 条")]),
    wrap("span", [
      txt(if state.filtered { "点亮 " } else { "绘制 " }),
      plain("b", state.lit.to_string()),
      txt(" 个点"),
    ]),
    labels,
  ])
}

///|
fn map_menu(
  io : SeriesMap,
  state : SurveyStatus,
  axis : String,
  dimension : String,
) -> @r.Node {
  fn trigger(open : Bool) -> @r.Node {
    let p = cls("button sm")
      .set("aria-label", "导出性能地图")
      .set("title", "导出性能地图")
      .set("aria-expanded", open)
    h("button", p, [glyph("Download")])
  }
  fn content(close : () -> Unit) -> @r.Node {
    fn item(
      kind : String,
      name : String,
      icon : String,
      disabled : Bool,
    ) -> @r.Node {
      let p = attrs()
        .set("disabled", disabled)
        .set("onClick", fn() {
          close()
          (io.export_file)(kind, axis, dimension, state.filtered)
        })
      h("button", p, [glyph(icon), txt(name)])
    }
    let disabled = state.invalid || (state.lit == 0 && !state.locations)
    @r.fragment([
      item("svg", "矢量图 · SVG", "PenLine", disabled),
      item("png", "高清图 · PNG", "Image", disabled),
      if io.points.length() > 1 {
        item("design", "设计对比 · CSV", "FileSpreadsheet", false)
      } else {
        @r.empty()
      },
      if io.points.length() > 0 {
        item("peers", "相近工况 · CSV", "FileSpreadsheet", state.invalid)
      } else {
        @r.empty()
      },
    ])
  }
  popover(trigger, content, "right", "map-download")
}

///|
fn map_design_actions(io : SeriesMap) -> @r.Node {
  let n = io.points.length()
  let edit = if n > 0 {
    toolbar_action(
      "button sm map-design-btn",
      "PenLine",
      "编辑设计点",
      io.edit,
    )
  } else {
    toolbar_action(
      "button sm map-design-btn primary",
      "Crosshair",
      "我的 ADC",
      io.edit,
    )
  }
  let add = if n > 0 {
    let label = if n >= 6 {
      "已达 6 个设计点，请先移除一个"
    } else {
      "新增设计点"
    }
    let props = cls("button sm primary add-design")
      .set("aria-label", "新增设计点")
      .set("disabled", n >= 6)
      .set("title", label)
      .set("onClick", io.add)
    h("button", props, [glyph("Plus"), plain("span", "新增设计")])
  } else {
    @r.empty()
  }
  div("design-actions", [edit, add])
}

///|
fn survey_note(
  io : SeriesMap,
  g : Axes,
  s : SurveyStatus,
  axis : String,
) -> @r.Node {
  if io.points.length() == 0 {
    return @r.empty()
  }
  let warning = if s.invalid {
    "请修正筛选范围。"
  } else if s.lit == 0 && io.list.length() > 0 {
    "匹配记录缺少当前指标。"
  } else if io.list.length() == 0 {
    "没有匹配记录，试试放宽条件。"
  } else {
    ""
  }
  let base = if io.points.length() > 1 {
    "基准 " + design_letter(io.reference) + " · "
  } else {
    ""
  }
  let factor = decimal(io.factor)
  let text = "相近工况 " +
    io.peers.to_string() +
    " 条 · 采样率和带宽均在设计值的 1/" +
    factor +
    " 至 " +
    factor +
    " 倍内。"
  let clipped = if g.status.iter().any(fn(v) { v == "图外" }) {
    "切至「总览」可看图外设计。"
  } else {
    ""
  }
  let detail = if axis == "sndr" {
    "设计 SNDR 的输入频率可能与文献 HF 不同。"
  } else {
    "请核对文献测量条件和功耗范围。"
  }
  div("bench-note", [
    plain("span", warning + base + text + clipped),
    plain("span", detail),
  ])
}

///|
#export_name("surveyMap")
pub fn survey_map(io : SeriesMap) -> @r.Node {
  let (axis, y_axis) = tool("map-y", "sndr")
  let (dimension, x_axis) = tool("map-x", "bw")
  let measured = @r.use_size()
  let blank : SurveyDot? = None
  let (hover, point) = @r.use_state(blank)
  let w = if measured.size.width > 0.0 { measured.size.width } else { 850.0 }
  let height = if measured.size.height > 0.0 {
    measured.size.height
  } else {
    380.0
  }
  let small = w < 470.0
  @r.effect_on([io.focus], fn() {
    if io.points.length() > 0 {
      measured.node.current.ensure_visible()
    } else {
      fn() { () }
    }
  })
  let g = @r.memo_all(
    [@r.dep(axis), @r.dep(dimension), @r.dep(w), @r.dep(height), io.token],
    fn() { (io.style)(axis, dimension, w, height) },
  )
  let filtered = io.list.length() != io.total ||
    io.active.length() > 0 ||
    io.speed.active ||
    io.bandwidth.active
  let invalid = io.speed.error != "" || io.bandwidth.error != ""
  let band = if dimension == "fs" { io.speed } else { io.bandwidth }
  // Hovering a record must not rebuild hundreds of other SVG circles.
  let layer = @r.memo_all(
    [
      @r.dep(g.dots),
      @r.dep(io.list),
      @r.dep(io.active),
      @r.dep(filtered),
      @r.dep(small),
      @r.dep(io.show),
    ],
    fn() { survey_dots(io, g.dots, filtered, small, point) },
  )
  let lit = layer.lit.length()
  let mut caption = ""
  for item in io.axes {
    if item.value == axis {
      caption = item.label
      break
    }
  }
  let name = match caption.split_once(" (") {
    Some((v, _)) => v.to_owned()
    None => caption
  }
  let state : SurveyStatus = {
    invalid,
    filtered,
    name,
    lit,
    locations: g.markers.length() > 0,
  }
  let controls = div("map-axes", [
    segments([("bw", "带宽"), ("fs", "采样率")], dimension, x_axis),
    choice(io.axes, axis, "纵轴", y_axis, false),
    map_menu(io, state, axis, dimension),
  ])
  let head = wrap("header", [
    wrap("h3", [glyph("ChartScatter"), txt("性能分布")]),
    map_count(io, state),
    map_design_actions(io),
    controls,
  ])
  let (cross, tooltip) = match hover {
    Some(d) if layer.lit.iter().any(fn(v) { @r.same(v, d) }) =>
      survey_hover(g, d, caption, w, height)
    _ => (@r.empty(), @r.empty())
  }
  let count = io.list.length().to_string()
  let stats = "匹配 " +
    count +
    " 条 · " +
    (if filtered { "点亮 " } else { "绘制 " }) +
    lit.to_string() +
    " 个点"
  let title = (if dimension == "fs" { "采样速度" } else { "信号带宽" }) +
    "与" +
    name +
    "，" +
    stats +
    "。点选彩色圆点查看详情，也可在下方文献记录中查看。"
  let props = attrs()
    .set("viewBox", "0 0 " + decimal(w) + " " + decimal(height))
    .set("fontSize", if small { 10.5 } else { 12.0 })
    .set("fill", "var(--muted)")
    .set("onMouseLeave", fn() { point(None) })
    .set("aria-label", "ADC 性能散点图")
    .set("role", "img")
  let svg = h("svg", props, [
    plain("desc", title),
    survey_axes(g, dimension, caption, height, band, invalid),
    layer.dots,
    design_markers(io, g),
    cross,
  ])
  let empty = if lit == 0 && !state.locations {
    let text = if invalid {
      "请修正筛选范围"
    } else if io.list.length() > 0 {
      "匹配记录缺少当前指标，可切换纵轴查看"
    } else {
      "没有匹配的记录，可放宽筛选条件"
    }
    div("scatter-empty", [txt(text)])
  } else {
    @r.empty()
  }
  let body = h(
    "div",
    cls("scatter").set("ref", measured.node).set("data-filtered", filtered),
    [svg, empty, tooltip],
  )
  h("section", cls("card panel map-panel"), [
    head,
    if io.points.length() > 1 {
      (io.strip)(axis, g.status)
    } else {
      @r.empty()
    },
    if io.points.length() > 0 {
      (io.summary)(axis)
    } else {
      @r.empty()
    },
    body,
    survey_note(io, g, state, axis),
  ])
}
