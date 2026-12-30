///|
/// Print colors are independent of the current screen theme.
fn print_ink(family : String) -> String {
  match family {
    "SAR" => "#2563d8"
    "NS-SAR" => "#d13f64"
    "Pipeline" => "#008675"
    "ΣΔ" => "#7446c8"
    "SS" => "#d3760e"
    "Flash" => "#aa389d"
    "VCO" => "#0782a0"
    "TI" => "#688313"
    "Folding" => "#9d5c09"
    "Two-Step" => "#175e53"
    "Time-based" => "#8f51a5"
    "Incremental" => "#ad2b47"
    "Subranging" => "#1b427b"
    "Algorithmic" => "#30734b"
    _ => "#697991"
  }
}

///|
pub(all) struct MapPrint {
  axis : String
  caption : String
  xAxis : String
  list : FixedArray[Paper]
  active : FixedArray[String]
  points : FixedArray[@bench.DesignPoint]
  reference : Int32
  colors : FixedArray[String]
  factor : Double
  nearby : Bool
  band : @bench.Interval
  filtered : Bool
  plot : (Double, Double) -> Axes
}

///|
pub(all) struct PrintImage {
  code : String
  width : Int32
  height : Int32
}

///|
priv struct MapWriter {
  out : StringBuilder
  source : MapPrint
  axes : Axes
  height : Int32
}

///|
let diamond_shape = "M0 -10L10 0L0 10L-10 0Z"

///|
fn fixed_coord(value : Double) -> String {
  compact(value, digits=3)
}

///|
fn MapWriter::write(self : MapWriter, markup : String) -> Unit {
  self.out.write_string(markup)
}

///|
fn MapWriter::label(
  self : MapWriter,
  x : Double,
  y : Double,
  content : String,
  style~ : String = "",
) -> Unit {
  let safe = @report.xml_escape(content)
  self.write(
    "<text x=\"\{fixed_coord(x)}\" y=\"\{fixed_coord(y)}\" \{style}>\{safe}</text>",
  )
}

///|
fn MapWriter::line(
  self : MapWriter,
  d : String,
  ink~ : String = "#d8e1ee",
) -> Unit {
  self.write(
    "<path d=\"\{d}\" stroke=\"\{ink}\" stroke-dasharray=\"4 4\" fill=\"none\"/>",
  )
}

///|
fn MapWriter::badge(
  self : MapWriter,
  i : Int32,
  x : Double,
  y : Double,
) -> Unit {
  let color = self.source.colors[i]
  let border = if i == self.source.reference { "#ffae38" } else { "#ffffff" }
  self.write(
    "<circle cx=\"\{fixed_coord(x)}\" cy=\"\{fixed_coord(y)}\" r=\"10\" fill=\"\{color}\" stroke=\"\{border}\" stroke-width=\"2\"/>",
  )
  self.label(
    x,
    y + 4.0,
    @bench.design_letter(i),
    style="fill=\"#fff\" font-size=\"12\" font-weight=\"bold\" text-anchor=\"middle\"",
  )
}

///|
fn MapWriter::title(
  self : MapWriter,
  count : Int32,
  reference : @bench.Mark?,
) -> Unit {
  let o = self.source
  let y = match o.caption.split_once(" (") {
    Some((name, _)) => name.to_owned()
    None => o.caption
  }
  let title = "ADC Studio · " +
    (if o.xAxis == "bw" { "带宽" } else { "采样率" }) +
    "与" +
    y
  let height = self.height
  self.write(
    "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1120\" height=\"\{height}\" viewBox=\"0 0 1120 \{height}\" fill=\"#344461\" font-size=\"13\" font-family=\"Inter,Microsoft YaHei,sans-serif\"><title>\{@report.xml_escape(title)}</title><rect width=\"100%\" height=\"100%\" fill=\"#fff\"/>",
  )
  self.label(
    32,
    39,
    title,
    style="font-size=\"22\" font-weight=\"bold\" fill=\"#122341\"",
  )
  let range = if o.nearby {
    " · 相近工况 " + decimal(o.factor) + " 倍内"
  } else {
    ""
  }
  self.label(
    1088,
    38,
    "匹配 \{o.list.length()} 条 · 绘制 \{count} 个点" + range,
    style="text-anchor=\"end\"",
  )
  if o.points.length() == 0 {
    self.label(
      32, 73, "工作点按原表架构标签分类，混合架构每个工作点绘制一次。",
    )
    return
  }
  let d = o.points[o.reference]
  if reference is Some(_) {
    self.write(
      "<path d=\"\{diamond_shape}\" transform=\"translate(42 69) scale(.8)\" fill=\"#ffac36\" stroke=\"#8e4e06\"/>",
    )
  }
  let prefix = if o.points.length() > 1 {
    "基准 " + @bench.design_letter(o.reference) + " · "
  } else {
    ""
  }
  self.label(
    60,
    74,
    prefix + d.name + " · " + @bench.design_name(d.source),
    style="font-weight=\"bold\" fill=\"#864200\"",
  )
  let axis = if o.axis == "sndr" { "SNDR" } else { y }
  let v = d.reading(o.axis)
  let reading = if v.is_finite() {
    @format.reading(v, o.axis)
  } else {
    "未填功耗"
  }
  self.label(
    1088,
    74,
    "采样率 " +
    @format.rate(d.fs) +
    " · BW " +
    frequency(d.bw) +
    " · " +
    axis +
    " " +
    reading,
    style="text-anchor=\"end\"",
  )
}

///|
fn MapWriter::axes_layer(self : MapWriter) -> Unit {
  let g = self.axes
  let left = decimal(g.left)
  let right = decimal(g.right)
  let top = decimal(g.top)
  let bottom = decimal(g.bottom)
  self.write("<g transform=\"translate(32 101)\">")
  self.label(g.left, 11, self.source.caption, style="font-weight=\"bold\"")
  for j in 0..<g.xTicks.length() {
    let v = g.xTicks[j]
    let x = fixed_coord((g.x)(v))
    self.line("M\{x} \{top}V\{bottom}")
    if j % g.xStep == 0 {
      self.label(
        numeric_value(x),
        g.bottom + 20.0,
        @format.scale_label(v),
        style="text-anchor=\"middle\"",
      )
    }
  }
  for v in g.yTicks {
    let y = fixed_coord((g.y)(v))
    self.line("M\{left} \{y}H\{right}")
    self.label(
      g.left - 9.0,
      numeric_value(y) + 4.0,
      (if g.log { "1e" } else { "" }) + decimal(v),
      style="text-anchor=\"end\"",
    )
  }
  let axis = if self.source.xAxis == "bw" {
    "信号带宽 (Hz · 对数)"
  } else {
    "采样速度 (S/s · 对数)"
  }
  self.label(
    (g.left + g.right) / 2.0,
    g.bottom + 41.0,
    axis,
    style="text-anchor=\"middle\"",
  )
  let band = self.source.band
  if band.active &&
    band.high >= g.xTicks[0] &&
    band.low <= g.xTicks[g.xTicks.length() - 1] {
    let start = fixed_coord((g.x)(band.low))
    let end = fixed_coord((g.x)(band.high))
    let width = fixed_coord(numeric_value(end) - numeric_value(start))
    let height = decimal(g.bottom - g.top)
    self.write(
      "<rect x=\"\{start}\" y=\"\{top}\" width=\"\{width}\" height=\"\{height}\" fill=\"#2463d8\" opacity=\".065\"/>",
    )
    self.line(
      "M\{start} \{top}V\{bottom}M\{end} \{top}V\{bottom}",
      ink="#7d9cd1",
    )
  }
}

///|
fn MapWriter::draw_targets(self : MapWriter, reference : @bench.Mark?) -> Unit {
  let g = self.axes
  let o = self.source
  for m in g.labels {
    let x = fixed_coord(m.cx)
    let y = fixed_coord(m.cy)
    self.write(
      "<path d=\"M\{x} \{y}L\{fixed_coord(m.x)} \{fixed_coord(m.y)}\" stroke=\"#41536b\" fill=\"none\"/>",
    )
    if m.index != o.reference {
      let ink = o.colors[m.index]
      self.write(
        "<path d=\"\{diamond_shape}\" transform=\"translate(\{x} \{y}) scale(.77)\" stroke=\"white\" stroke-width=\"2\" fill=\"\{ink}\"/>",
      )
    }
  }
  if reference is Some(mark) {
    let x = fixed_coord(mark.cx)
    let y = fixed_coord(mark.cy)
    self.line(
      "M\{decimal(g.left)} \{y}H\{x}V\{decimal(g.bottom)}",
      ink="#b36a05",
    )
    self.write(
      "<g transform=\"translate(\{x} \{y})\"><path d=\"\{diamond_shape}\" fill=\"#ffac36\" stroke=\"#fff\" stroke-width=\"5\"/><path d=\"\{diamond_shape}\" fill=\"none\" stroke=\"#8e4e06\" stroke-width=\"1.5\"/><circle r=\"3\" fill=\"#122341\"/></g>",
    )
  }
  for m in g.labels {
    self.badge(m.index, m.x, m.y)
  }
  self.write("</g>")
  if o.points.length() > 1 {
    for i in 0..<o.points.length() {
      let p = o.points[i]
      let x = (45 + i % 2 * 532).to_double()
      let y = (602 + i / 2 * 52).to_double()
      self.badge(i, x, y + 5.0)
      self.label(x + 20.0, y, p.name, style="font-weight=\"bold\"")
      let parts : Array[String] = []
      if i == o.reference {
        parts.push("基准")
      }
      parts.push(@bench.design_name(p.source))
      if p.review == 1 {
        parts.push("需复核")
      }
      parts.push(@format.rate(p.fs))
      parts.push(frequency(p.bw))
      parts.push(@format.reading(p.reading(o.axis), o.axis))
      if g.status[i] != "" {
        parts.push(g.status[i])
      }
      self.label(
        x + 20.0,
        y + 20.0,
        parts.join(" · "),
        style="font-size=\"12\"",
      )
    }
  }
}

///|
fn Paper::pick_tag(p : Paper, active : FixedArray[String]) -> String {
  for tag in p.tags {
    if active.iter().any(fn(k) { k == tag }) {
      return tag
    }
  }
  p.tags[0]
}

///|
#export_name("mapPicture")
pub fn map_picture(o : MapPrint) -> PrintImage {
  let height = 632 +
    (if o.points.length() > 1 { (o.points.length() + 1) / 2 * 52 } else { 0 })
  let g = (o.plot)(1056, 412)
  let draw : MapWriter = { source: o, out: StringBuilder(), axes: g, height, }
  let mut reference = None
  for m in g.markers {
    if m.index == o.reference {
      reference = Some(m)
      break
    }
  }
  let matches : Map[Int32, Bool] = Map([])
  for p in o.list {
    matches[p.index] = true
  }
  let on : Array[SurveyDot] = []
  let off : Array[SurveyDot] = []
  for dot in g.dots {
    if matches.contains(dot.p.index) {
      on.push(dot)
    } else {
      off.push(dot)
    }
  }
  draw.title(on.length(), reference)
  draw.axes_layer()
  draw.write("<g fill=\"#ced6e1\" opacity=\".75\">")
  for d in off {
    draw.write(
      "<circle cx=\"\{fixed_coord(d.cx)}\" cy=\"\{fixed_coord(d.cy)}\" r=\"3\"/>",
    )
  }
  draw.write("</g><g stroke=\"#fff\" stroke-width=\".8\">")
  let radius = if o.filtered && on.length() < 50 { "5.8" } else { "4.3" }
  let families : Array[String] = []
  for d in on {
    let family = d.p.pick_tag(o.active)
    if !families.contains(family) {
      families.push(family)
    }
    let ink = print_ink(family)
    draw.write(
      "<circle cx=\"\{fixed_coord(d.cx)}\" cy=\"\{fixed_coord(d.cy)}\" r=\"\{radius}\" fill=\"\{ink}\"/>",
    )
  }
  draw.write("</g>")
  draw.draw_targets(reference)
  for i in 0..<families.length() {
    let f = families[i]
    let x = 42 + i % 8 * 130
    let y = 544 + i / 8 * 26
    draw.write(
      "<circle cx=\"\{x}\" cy=\"\{y-4}\" r=\"5\" fill=\"\{print_ink(f)}\"/>",
    )
    draw.label((x + 12).to_double(), y.to_double(), f)
  }
  let footer = (height - 24).to_double()
  draw.label(
    32,
    footer,
    "B. Murmann · ADC Performance Survey 1997–2026  |  ISSCC & VLSI  |  2026-08-01",
    style="font-size=\"12\"",
  )
  let note = if o.points.length() > 0 && o.axis == "sndr" {
    "设计 SNDR 的测试条件可能与文献 HF 不同"
  } else {
    "BW = fsnyq / 2"
  }
  draw.label(1088, footer, note, style="text-anchor=\"end\" font-size=\"12\"")
  draw.write("</svg>")
  { code: draw.out.to_string(), width: 1120, height, }
}
