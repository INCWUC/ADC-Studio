///|
pub(all) struct SpectrumInput {
  a : Measurement
  overlay : FixedArray[Double]
  comparison : String
  overlay_peak : Double
  theory : Bool
  multi : @dsp.Multitone?
  markers : Bool
  floor : Bool
  band : Bool
  id : String
  focus : Focus?
  depth : Double
  download : () -> Unit
}

///|
priv struct PlotInfo {
  source : SpectrumInput
  view : @plot.SpectrumView
  width : Double
  height : Double
  unit : String
  density : Bool
  bottom : Double
  end : Double
}

///|
fn decimal(x : Double) -> String {
  @format.decimal(x)
}

///|
fn clamp(x : Double, lo : Double, hi : Double) -> Double {
  Double::min(hi, Double::max(lo, x))
}

///|
fn at(x : Double, y : Double) -> @r.Props {
  attrs().set("x", x).set("y", y)
}

///|
fn translate(x : Double, y : Double) -> String {
  "translate(" + decimal(x) + " " + decimal(y) + ")"
}

///|
fn dot(x : Double, y : Double, r : Double, p : @r.Props) -> @r.Node {
  h("circle", p.set("cx", x).set("cy", y).set("r", r), [])
}

///|
fn svg_line(
  x1 : Double,
  y1 : Double,
  x2 : Double,
  y2 : Double,
  p : @r.Props,
) -> @r.Node {
  h("line", p.set("x1", x1).set("x2", x2).set("y1", y1).set("y2", y2), [])
}

///|
fn box(width : Double, height : Double, style : @r.Props) -> @r.Node {
  h("rect", style.set("width", width).set("height", height), [])
}

///|
fn label_at(text : String, p : @r.Props) -> @r.Node {
  h("text", p, [txt(text)])
}

///|
fn outlined(color : String) -> @r.Props {
  attrs()
  .set("fill", color)
  .set("stroke", "#0e1c33")
  .set("strokeWidth", 3)
  .set("paintOrder", "stroke")
}

///|
fn plot_defs(p : PlotInfo) -> @r.Node {
  let v = p.view
  let id = p.source.id
  fn gradient(
    name : String,
    y1 : Double,
    y2 : Double,
    units : String,
    stops : FixedArray[@r.Node],
  ) -> @r.Node {
    let props = attrs()
      .set("id", name + "-" + id)
      .set("x1", 0)
      .set("y1", y1)
      .set("x2", 0)
      .set("y2", y2)
      .set("gradientUnits", units)
    h("linearGradient", props, stops)
  }
  fn stop(offset : String, color : String, opacity : String) -> @r.Node {
    let props = attrs().set("stopColor", color)
    if offset != "" {
      ignore(props.set("offset", offset))
    }
    if opacity != "" {
      ignore(props.set("stopOpacity", opacity))
    }
    h("stop", props, [])
  }
  let glow = gradient("fill", 0, 1, "objectBoundingBox", [
    stop("0", "#55cffd", ".5"),
    stop(".72", "#2c90ed", ".32"),
    stop("1", "#265cff", ".06"),
  ])
  let stroke = gradient("stroke", v.top, p.bottom, "userSpaceOnUse", [
    stop("", "#8de9ff", ""),
    stop(".65", "#56ceff", ""),
    stop(".86", "#3f9fff", ""),
    stop("1", "#3974e4", ""),
  ])
  let mask = box(v.w + 0.5, v.h + 2.0, at(v.left, v.top - 2.0))
  wrap("defs", [
    glow,
    stroke,
    h("clipPath", attrs().set("id", "bound-" + id), [mask]),
  ])
}

///|
fn scope_axes(p : PlotInfo) -> @r.Node {
  let g = p.view
  let a = p.source.a
  let small = p.width < 540.0
  let freq = g.hi.to_double() * a.df
  let (unit, suffix) = if freq >= 1.0e9 {
    (1.0e9, "GHz")
  } else if freq >= 1.0e6 {
    (1.0e6, "MHz")
  } else if freq >= 1.0e3 {
    (1.0e3, "kHz")
  } else {
    (1.0, "Hz")
  }
  let y_ticks = g.y_ticks()
  let horizontal = FixedArray::makei(y_ticks.length(), fn(i) {
    let v = y_ticks[i]
    let y = g.y(v - g.offset)
    let dash = if v == g.maximum || v == g.maximum - g.depth {
      ""
    } else {
      "4 4"
    }
    let style = attrs()
      .set("stroke", "#253851")
      .set("strokeWidth", ".85")
      .set("strokeDasharray", dash)
    h("g", attrs().set("key", i), [
      svg_line(g.left, y, p.end, y, style),
      axis_text(decimal(v), g.left - 11.0, y + 3.8, "end"),
    ])
  })
  let x_ticks = g.x_ticks(small, a.df, unit)
  let mut edge = @double.neg_infinity
  let mut previous = ""
  let vertical = FixedArray::makei(x_ticks.length(), fn(i) {
    let t = x_ticks[i]
    let x = g.x(t)
    let v = t * a.df / unit
    let label = if g.log || (v != 0.0 && v.abs() < 0.00001) {
      decimal(@format.significant(v, 3))
    } else {
      compact(v, digits=6)
    }
    let half = label.length().to_double() * (if small { 3.45 } else { 3.85 })
    let center = clamp(x, half + 2.0, p.width - half - 3.0)
    let caption = if center - half < edge + 5.0 || previous == label {
      @r.empty()
    } else {
      edge = center + half
      previous = label
      axis_text(label, center, p.bottom + 19.0, "middle")
    }
    let style = attrs()
      .set("stroke", "#233750")
      .set("strokeWidth", ".8")
      .set("strokeDasharray", "4 4")
    h("g", attrs().set("key", i), [
      svg_line(x, g.top, x, p.bottom, style),
      caption,
    ])
  })
  let header = at(g.left, 14).set("fontWeight", "500").set("fill", "#9eb2ce")
  let title = at(g.left + g.w / 2.0, p.height - 2.0)
    .set("textAnchor", "middle")
    .set("fontWeight", "500")
    .set("fill", "#afc0d8")
  @r.fragment([
    box(p.width, p.height, attrs().set("fill", "#0e1c33")),
    label_at(p.unit, header),
    @r.fragment(horizontal),
    @r.fragment(vertical),
    label_at("频率 (" + suffix + ")", title),
  ])
}

///|
priv struct PeakTags {
  primary : Bool
  x : Double
  y : Double
  harmonics : Array[@dsp.Tone]
  bw_x : Double
  bw_y : Double
}

///|
fn PlotInfo::db(p : PlotInfo, t : @dsp.Tone) -> Double {
  if p.density {
    p.source.a.spectrum[t.bin]
  } else {
    t.db
  }
}

///|
/// Prefer stronger harmonics in a crowded plot and dock the bandwidth
/// label away from the fundamental card and retained harmonic labels.
fn position_tags(p : PlotInfo) -> PeakTags {
  let s = p.source
  let a = s.a
  let g = p.view
  let f0 = a.tones[0]
  let primary = s.multi is None &&
    @report.resolved(f0) &&
    a.max - a.min > 1.0e-14 &&
    g.contains(a.peak)
  let peak = g.bin_x(a.peak)
  let x = clamp(
    peak + (if peak > p.end - 149.0 { -146.0 } else { 10.0 }),
    g.left,
    p.end - 139.0,
  )
  let y = clamp(g.y(p.db(f0)) - 10.0, g.top - 9.0, p.bottom - 44.0)
  fn touches(cx : Double, cy : Double) -> Bool {
    primary &&
    g.w > 140.0 &&
    cx > x - 16.0 &&
    cx < x + 153.0 &&
    cy > y - 12.0 &&
    cy < y + 56.0
  }
  let candidates : Array[@dsp.Tone] = []
  for i in 1..<a.tones.length() {
    let t = a.tones[i]
    if @report.resolved(t) &&
      g.contains(t.bin) &&
      p.db(t) + g.offset > g.maximum - g.depth + 8.0 {
      candidates.push(t)
    }
  }
  candidates.sort_by(fn(left, right) { right.db.compare(left.db) })
  let harmonics : Array[@dsp.Tone] = []
  for t in candidates {
    let cx = g.bin_x(t.bin)
    let cy = g.y(p.db(t))
    if (cx - peak).abs() <= 20.0 || touches(cx, cy - 18.0) {
      continue
    }
    if !harmonics
      .iter()
      .any(fn(u) {
        (cx - g.bin_x(u.bin)).abs() < 32.0 && (g.y(p.db(u)) - cy).abs() < 42.0
      }) {
      harmonics.push(t)
    }
  }
  let boundary = g.bin_x(a.last)
  let bw_x = boundary + (if boundary > p.end - 29.0 { -16.0 } else { 16.0 })
  let mut bw_y = g.top + 15.0
  while bw_y < p.bottom - 15.0 &&
        (
          touches(bw_x, bw_y - 4.0) ||
          (
            s.markers &&
            harmonics
            .iter()
            .any(fn(t) {
              (g.bin_x(t.bin) - bw_x).abs() < 30.0 &&
              (g.y(p.db(t)) - 14.0 - bw_y).abs() < 20.0
            })
          )
        ) {
    bw_y += 18.0
  }
  { primary, x, y, harmonics, bw_x, bw_y, }
}

///|
fn shade_band(p : PlotInfo, tags : PeakTags) -> @r.Node {
  let source = p.source
  let a = source.a
  let g = p.view
  fn shade(x : Double, width : Double) -> @r.Node {
    box(width, g.h, at(x, g.top).set("fill", "#2288fe").set("opacity", ".12"))
  }
  if source.band {
    return @r.empty()
  }
  if source.multi is Some(m) {
    if m.hi <= g.lo || m.lo >= g.hi {
      return @r.empty()
    }
    let x = g.bin_x(Int32::max(g.lo, m.lo))
    return shade(x, g.bin_x(Int32::min(g.hi, m.hi)) - x)
  }
  if a.p.osr <= 1.0 || a.last <= g.lo || a.last >= g.hi {
    return @r.empty()
  }
  let stop = g.bin_x(a.last)
  let path = "M" +
    decimal(stop) +
    " " +
    decimal(g.top) +
    "V" +
    decimal(p.bottom)
  let label = if tags.bw_y < p.bottom - 15.0 {
    label_at(
      "BW",
      outlined("#afbdff")
      .set("x", tags.bw_x)
      .set("y", tags.bw_y)
      .set("textAnchor", "middle"),
    )
  } else {
    @r.empty()
  }
  @r.fragment([
    shade(g.left, stop - g.left),
    svg_path(
      path,
      attrs().set("stroke", "#7e94fa").set("strokeDasharray", "5 4"),
    ),
    label,
  ])
}

///|
fn noise_baseline(p : PlotInfo) -> @r.Node {
  let a = p.source.a
  if !p.source.floor || !a.floor.is_finite() {
    return @r.empty()
  }
  let g = p.view
  let y = g.y(a.floor)
  let pen = attrs()
    .set("stroke", "#c6a6ff")
    .set("strokeDasharray", "6 5")
    .set("strokeWidth", "1.5")
  let label = outlined("#e1ceff")
    .set("x", p.end - 3.0)
    .set("y", y - 7.0)
    .set("fontWeight", 600)
    .set("textAnchor", "end")
  wrap("g", [
    svg_line(g.left, y, p.end, y, pen),
    label_at(quantity(a.floor + g.offset, digits=1) + " " + p.unit, label),
  ])
}

///|
fn spectrum_path(
  p : PlotInfo,
  values : FixedArray[Double],
  resolution : Double,
) -> String {
  let g = p.view
  let keys = [
    @r.dep(values),
    @r.dep(g.lo),
    @r.dep(g.hi),
    @r.dep(p.width),
    @r.dep(p.height),
    @r.dep(g.log),
    @r.dep(g.maximum),
    @r.dep(g.offset),
    @r.dep(g.depth),
  ]
  @r.memo_all(FixedArray::from_array(keys[:]), fn() {
    if values.length() == 0 {
      ""
    } else {
      g.path(values, resolution, fn(x) { quantity(x) })
    }
  })
}

///|
fn spectrum_paths(p : PlotInfo, tags : PeakTags) -> @r.Node {
  let s = p.source
  let g = p.view
  let id = s.id
  let path = spectrum_path(p, s.a.spectrum, 1.65)
  let overlay = spectrum_path(p, s.overlay, 1.4)
  let baseline = decimal(p.bottom)
  let area = path +
    " L" +
    decimal(g.bin_x(g.hi)) +
    " " +
    baseline +
    " L" +
    decimal(g.bin_x(g.lo)) +
    " " +
    baseline +
    "Z"
  let glow = attrs()
    .set("fill", "none")
    .set("stroke", "#2076ee")
    .set("strokeOpacity", ".24")
    .set("strokeWidth", "2.7")
  let pen = attrs()
    .set("fill", "none")
    .set("data-trace", "")
    .set("stroke", "url(#stroke-" + id + ")")
    .set("strokeOpacity", ".94")
    .set("strokeWidth", ".9")
    .set("strokeLinejoin", "round")
  let extra = if overlay != "" {
    let width = if s.theory { 2.0 } else { 0.9 }
    let alpha = if s.theory { 1.0 } else { 0.74 }
    svg_path(
      overlay,
      attrs()
      .set("stroke", "#cc91ff")
      .set("strokeWidth", width)
      .set("opacity", alpha)
      .set("fill", "none"),
    )
  } else {
    @r.empty()
  }
  h("g", attrs().set("clipPath", "url(#bound-" + id + ")"), [
    shade_band(p, tags),
    svg_path(area, attrs().set("fill", "url(#fill-" + id + ")")),
    svg_path(path, glow),
    svg_path(path, pen),
    extra,
    noise_baseline(p),
  ])
}

///|
fn fundamental_marker(p : PlotInfo, tags : PeakTags) -> @r.Node {
  if !tags.primary {
    return @r.empty()
  }
  let g = p.view
  let a = p.source.a
  let first = a.tones[0]
  let x = g.bin_x(a.peak)
  let y = g.y(p.db(first))
  let below = Double::max(
    g.maximum - g.depth - g.offset + 2.0,
    a.spectrum[Int32::max(1, a.peak - a.radius - 4)],
  )
  let label = if g.w > 140.0 {
    let f = "F1  ·  " + frequency(first.freq, digits=4)
    let db = (if p.density { "积分 " } else { "" }) +
      quantity(first.db) +
      " dBFS"
    h("g", attrs().set("transform", translate(tags.x, tags.y)), [
      box(
        137,
        44,
        attrs().set("rx", 7).set("fill", "#103442").set("stroke", "#246661"),
      ),
      label_at(
        f,
        at(10, 17)
        .set("fill", "#59ead4")
        .set("fontWeight", "640")
        .set("fontSize", "12"),
      ),
      label_at(db, at(10, 34).set("fill", "#d9efef").set("fontSize", "11.5")),
    ])
  } else {
    @r.empty()
  }
  wrap("g", [
    svg_line(
      x,
      y,
      x,
      g.y(below),
      attrs().set("stroke", "#51e1d8").set("strokeWidth", "1.7"),
    ),
    dot(x, y, 6, attrs().set("fill", "#3be6c3").set("opacity", ".18")),
    dot(
      x,
      y,
      3.6,
      attrs()
      .set("fill", "#4be4ca")
      .set("stroke", "#c5fff4")
      .set("strokeWidth", 1),
    ),
    label,
  ])
}

///|
fn harmonic_markers(p : PlotInfo, tags : PeakTags) -> @r.Node {
  if !p.source.markers {
    return @r.empty()
  }
  let g = p.view
  let a = p.source.a
  let labels = FixedArray::makei(tags.harmonics.length(), fn(i) {
    let t = tags.harmonics[i]
    let y = g.y(p.db(t))
    let group = attrs()
      .set("key", t.order)
      .set("transform", translate(g.bin_x(t.bin), y))
    let height = Double::max(
      0.0,
      g.y(a.spectrum[Int32::min(a.half, t.bin + 6)]) - y,
    )
    let line = attrs()
      .set("y1", 0)
      .set("y2", height)
      .set("stroke", "#ffbb62")
      .set("strokeWidth", "1.4")
    let text = attrs()
      .set("y", "-14.2")
      .set("textAnchor", "middle")
      .set("fontWeight", "600")
      .set("fill", "#ffce87")
      .set("fontSize", "11")
    h("g", group, [
      h("line", line, []),
      h(
        "circle",
        attrs().set("r", 3).set("fill", "#ffc574").set("stroke", "#ffe5b9"),
        [],
      ),
      box(
        26,
        18,
        at(-13, -27)
        .set("rx", 4)
        .set("fill", "#3b3028")
        .set("stroke", "#684a29"),
      ),
      label_at("H" + t.order.to_string(), text),
    ])
  })
  @r.fragment(labels)
}

///|
fn product_markers(p : PlotInfo) -> @r.Node {
  guard p.source.multi is Some(m) else { return @r.empty() }
  let g = p.view
  let placed : Array[(Double, Double)] = []
  let nodes : Array[@r.Node] = []
  for v in m.products {
    let tone = v.kind == "F"
    if !tone && v.kind != "IM3" && v.kind != "IM2" {
      continue
    }
    if !v.db.is_finite() ||
      !g.contains(v.bin) ||
      v.db < g.maximum - g.depth + 4.0 {
      continue
    }
    let x = g.bin_x(v.bin)
    let y = g.y(v.db)
    let dx = clamp(x, g.left + 15.0, p.end - 15.0)
    let mut dy = clamp(y - 22.0, g.top - 10.0, p.bottom - 20.0)
    for _ in 0..<4 {
      if !placed
        .iter()
        .any(fn(pt) { (pt.0 - dx).abs() < 36.0 && (pt.1 - dy).abs() < 21.0 }) {
        break
      }
      dy += 22.0
    }
    if dy > p.bottom - 10.0 || (!tone && placed.length() > 12) {
      continue
    }
    placed.push((dx, dy))
    let color = if tone { "#59ead4" } else { "#ffc16a" }
    let fill = if tone { "#104547" } else { "#513628" }
    let path = "M" +
      decimal(x) +
      " " +
      decimal(y) +
      "L" +
      decimal(dx) +
      " " +
      decimal(dy)
    nodes.push(
      h("g", attrs().set("key", v.bin).set("fill", color), [
        svg_path(path, attrs().set("stroke", color).set("fill", "none")),
        dot(x, y, 3, attrs()),
        box(30, 18, at(dx - 15.0, dy - 9.0).set("rx", 4).set("fill", fill)),
        label_at(
          if tone {
            v.label
          } else {
            v.kind
          },
          at(dx, dy + 3.5).set("textAnchor", "middle").set("fontWeight", 650),
        ),
      ]),
    )
  }
  @r.fragment(FixedArray::from_array(nodes[:]))
}

///|
fn cursor_info(p : PlotInfo, bin : Int32) -> @r.Node {
  let g = p.view
  let a = p.source.a
  if !g.contains(bin) || bin >= a.spectrum.length() {
    return @r.empty()
  }
  let x = g.bin_x(bin)
  let y = g.y(a.spectrum[bin])
  let dx = clamp(
    x + (if x > p.end - 170.0 { -166.0 } else { 10.0 }),
    g.left,
    p.end - 156.0,
  )
  let dy = clamp(y - 85.0, g.top, p.bottom - 71.0)
  let path = "M" +
    decimal(x) +
    " " +
    decimal(g.top) +
    "V" +
    decimal(p.bottom) +
    "M" +
    decimal(g.left) +
    " " +
    decimal(y) +
    "H" +
    decimal(p.end)
  let style = attrs()
    .set("stroke", "#99afca")
    .set("strokeWidth", ".8")
    .set("strokeDasharray", "4 3")
  let first = a.tones[0]
  let (available, reference) = match p.source.multi {
    Some(m) => (m.reference.is_finite(), m.reference)
    None => (a.reason == "" && @report.resolved(first), first.db)
  }
  let rel = if a.max > a.min && available {
    " · " + quantity(a.spectrum[bin] - reference, digits=1) + " dBc"
  } else {
    ""
  }
  let text = "Bin " + bin.to_string() + rel
  let value = quantity(a.spectrum[bin] + g.offset) + " " + p.unit
  let badge = h("g", attrs().set("transform", translate(dx, dy)), [
    box(
      155,
      70,
      attrs().set("rx", 6).set("fill", "#f4f8ff").set("stroke", "#d2e2ff"),
    ),
    label_at(
      frequency(bin.to_double() * a.df, digits=5),
      at(11, 20).set("fontWeight", 600).set("fill", "#182c45"),
    ),
    label_at(value, at(11, 40).set("fontWeight", 600).set("fill", "#2158ed")),
    label_at(text, at(11, 58).set("fill", "#526788").set("fontSize", "10.5")),
  ])
  h("g", attrs().set("data-transient", "").set("pointerEvents", "none"), [
    svg_path(path, style),
    dot(x, y, 3.5, attrs().set("stroke", "#e6f6ff").set("fill", "#258aed")),
    badge,
  ])
}

///|
fn scope_footer(
  s : SpectrumInput,
  locked : Bool,
  area : Bool,
  cross : Int32,
) -> @r.Node {
  let multi = s.multi is Some(_)
  let keys = wrap("div", [
    wrap("span", [wrap("i", []), txt("信号谱")]),
    wrap("span", [wrap("i", []), txt(if multi { "载波" } else { "基波" })]),
    if s.markers || multi {
      wrap("span", [wrap("i", []), txt(if multi { "互调" } else { "谐波" })])
    } else {
      @r.empty()
    },
    if s.theory {
      h("span", cls("overlay-key"), [wrap("i", []), txt("理论")])
    } else {
      @r.empty()
    },
    if s.comparison != "" {
      h("span", cls("overlay-key").set("title", s.comparison), [
        wrap("i", []),
        txt("对照"),
      ])
    } else {
      @r.empty()
    },
  ])
  let frames = s.a.frames
  let label = if locked {
    let prefix = if s.focus is Some(f) && f.bin == cross {
      f.title + " · "
    } else {
      ""
    }
    @r.fragment([
      @r.component("Crosshair", attrs().set("size", 13), []),
      txt(" " + prefix + "单击解锁"),
    ])
  } else if area {
    txt("双击重置")
  } else {
    let prefix = if frames > 1 { frames.to_string() + " 段 · " } else { "" }
    txt(prefix + "Δf = " + frequency(s.a.df, digits=2))
  }
  h("footer", cls("scope-foot"), [keys, h("span", cls("freq-note"), [label])])
}

///|
fn scope_header(
  p : PlotInfo,
  full : Bool,
  set_full : (Bool) -> Unit,
  area : Bool,
  change_log : (Bool) -> Unit,
  change_density : (Bool) -> Unit,
  zoom : (Double) -> Unit,
  reset : () -> Unit,
) -> @r.Node {
  let s = p.source
  let g = p.view
  let scale = segments(
    [("linear", "线性"), ("log", "对数")],
    if g.log {
      "log"
    } else {
      "linear"
    },
    fn(k) { change_log(k == "log") },
    small=true,
  )
  let psd = if !s.theory && (s.id == "primary" || s.id == "export") {
    let props = cls("psd-btn")
      .set("type", "button")
      .set("aria-label", "功率谱密度")
      .set("aria-pressed", p.density)
      .set(
        "title", "显示功率谱密度 dBFS/Hz，基波标注保留积分电平",
      )
      .set("onClick", fn() { change_density(!p.density) })
    h("button", props, [txt("PSD")])
  } else {
    @r.empty()
  }
  let buttons = div("scope-toolbar", [
    psd,
    scale,
    h("i", cls("sep"), []),
    icon_button(
      "放大频谱",
      glyph("ZoomIn"),
      fn() { zoom(0.5) },
      "scope-zoom",
      g.hi - g.lo <= 10,
    ),
    icon_button(
      "缩小频谱",
      glyph("ZoomOut"),
      fn() { zoom(2.0) },
      "scope-zoom",
      !area,
    ),
    icon_button("重置视图", glyph("RotateCcw"), reset, "", false),
    h("i", cls("sep"), []),
    icon_button("下载频谱图 PNG", glyph("Download"), s.download, "", false),
    icon_button(
      if full {
        "退出全屏"
      } else {
        "全屏查看"
      },
      glyph(if full { "Minimize" } else { "Expand" }),
      fn() { set_full(!full) },
      "",
      false,
    ),
  ])
  let text = ticks_text(s.a.p.n) + " 点 · " + s.a.p.win
  let title = wrap("h3", [
    glyph("ChartNoAxesCombined"),
    txt("输出频谱"),
    h("span", cls("scope-meta"), [txt(text)]),
  ])
  h("header", cls("scope-head"), [title, buttons])
}

///|
#export_name("interactiveSpectrum")
pub fn interactive_spectrum(s : SpectrumInput) -> @r.Node {
  let a = s.a
  let (full, set_full) = @r.use_state(false)
  let (log, change_log) = @r.use_state(false)
  let (density, set_density) = @r.use_state(false)
  let none : @plot.Interval? = None
  let (area, set_area) = @r.use_state(none)
  let (cursor, point) = @r.use_state(-1)
  let (locked, lock) = @r.use_state(false)
  let drag = @r.use_ref(-1)
  let (rubber, end_drag) = @r.use_state(-1)
  let svg_ref = @r.element_ref()
  let holder = @r.use_size()
  let width = if holder.size.width > 0.0 { holder.size.width } else { 800.0 }
  let height = if holder.size.height > 0.0 { holder.size.height } else { 360.0 }
  let (first, limit) = if !s.band {
    (0, a.half)
  } else {
    match s.multi {
      Some(m) => (m.lo, m.hi)
      None => (0, a.last)
    }
  }
  let f0 = a.tones[0]
  let offset = if density { -@dsp.power_db(a.enbw * a.df) } else { 0.0 }
  let highest = Double::max(
    f0.db,
    Double::max(a.spectrum[a.globalPeak], s.overlay_peak),
  )
  let g = @plot.viewport(
    width,
    height,
    first,
    limit,
    area,
    log,
    highest,
    s.depth,
    offset,
  )
  let p : PlotInfo = {
    source: s,
    view: g,
    width,
    height,
    unit: if density {
      "dBFS/Hz"
    } else {
      "dBFS"
    },
    density,
    bottom: g.top + g.h,
    end: g.left + g.w,
  }
  let cross = if g.contains(cursor) { cursor } else { -1 }
  fn cancel_drag() -> Unit {
    drag.current = -1
    end_drag(-1)
  }
  fn reset() -> Unit {
    set_area(None)
    point(-1)
    lock(false)
    cancel_drag()
  }
  fn zoom(factor : Double) -> Unit {
    let target = g.zoom(factor, cross, a.peak)
    set_area(target)
    if target is Some(_) {
      point(-1)
      lock(false)
    }
  }
  @r.effect_on([@r.dep(a), @r.dep(s.band), @r.dep(log), @r.dep(s.multi)], fn() {
    reset()
    fn() { () }
  })
  @r.effect_on([@r.dep(s.focus)], fn() {
    if s.focus is Some(f) && f.bin >= first && f.bin <= limit {
      let pad = Int32::max(18, 4 * a.radius)
      set_area(
        Some({
          lo: Int32::max(0, f.bin - pad),
          hi: Int32::min(limit, f.bin + pad),
        }),
      )
      point(f.bin)
      lock(true)
      svg_ref.current.center(".scope")
    }
    fn() { () }
  })
  @r.active(full, fn() {
    let release = @r.freeze_scroll()
    let remove = @r.listen(
      true,
      "keydown",
      fn(e) { if e.key() == "Escape" { set_full(false) } },
      false,
    )
    fn() {
      remove()
      release()
    }
  })
  fn index(e : @r.Event) -> Int32 {
    g.index_at(e.client_x() - e.box().left)
  }
  fn down(e : @r.Event) -> Unit {
    if e.button() != 0 {
      return
    }
    let bin = index(e)
    drag.current = bin
    end_drag(bin)
    e.capture_pointer()
  }
  fn drag_to(e : @r.Event) -> Unit {
    let bin = index(e)
    if drag.current >= 0 {
      end_drag(bin)
    }
    if !locked {
      point(bin)
    }
  }
  fn up(e : @r.Event) -> Unit {
    let i = drag.current
    let j = index(e)
    if i >= 0 && (g.bin_x(i) - g.bin_x(j)).abs() > 6.0 && (i - j).abs() >= 5 {
      set_area(Some({ lo: Int32::min(i, j), hi: Int32::max(i, j), }))
      lock(false)
      point(-1)
    } else {
      lock(!locked)
      point(if locked { -1 } else { j })
    }
    cancel_drag()
  }
  let name = if f0.empty {
    "FFT 频谱，未检出基波"
  } else {
    "FFT 频谱，峰值频率 " + frequency(f0.freq)
  }
  let bbox = "0 0 " + decimal(width) + " " + decimal(height)
  let props = attrs()
    .set("xmlns", "http://www.w3.org/2000/svg")
    .set("id", "spectrum-" + s.id)
    .set("ref", svg_ref)
    .set("viewBox", bbox)
    .set("role", "img")
    .set("aria-label", name)
    .set("fontFamily", "Inter, Arial, Microsoft YaHei, sans-serif")
    .set("fontSize", if width < 540.0 { 10.5 } else { 11.5 })
    .set("fill", "#a4b9d5")
    .set("onDoubleClick", reset)
    .set("onPointerDown", down)
    .set("onPointerMove", drag_to)
    .set("onPointerUp", up)
    .set("onPointerCancel", cancel_drag)
    .set("onPointerLeave", fn() { if !locked { point(-1) } })
  let selection = if rubber >= 0 && drag.current >= 0 {
    let x = g.bin_x(Int32::min(rubber, drag.current))
    let dx = (g.bin_x(drag.current) - g.bin_x(rubber)).abs()
    box(
      dx,
      g.h,
      at(x, g.top)
      .set("data-transient", "")
      .set("fill", "#5597ff")
      .set("opacity", ".25"),
    )
  } else {
    @r.empty()
  }
  let tags = position_tags(p)
  let plot = h("svg", props, [
    plot_defs(p),
    scope_axes(p),
    spectrum_paths(p, tags),
    product_markers(p),
    fundamental_marker(p, tags),
    harmonic_markers(p, tags),
    selection,
    cursor_info(p, cross),
  ])
  let style = cls(if full { "scope fullscreen" } else { "scope" }).set(
    "aria-label", "输出频谱图",
  )
  h("section", style, [
    scope_header(
      p,
      full,
      set_full,
      area is Some(_),
      change_log,
      set_density,
      zoom,
      reset,
    ),
    h("div", cls("scope-plot").set("ref", holder.node), [plot]),
    scope_footer(s, locked, area is Some(_), cross),
  ])
}
