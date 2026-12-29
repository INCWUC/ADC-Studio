///|
pub(all) struct RawTrace {
  time : FixedArray[Double]
  value : FixedArray[Double]
  clockTime : FixedArray[Double]
  clockValue : FixedArray[Double]
  level : Double
  events : FixedArray[Double]
  left : Double
  right : Double
  units : String
  step : Bool
  approx : Bool
  clockStep : Bool
}

///|
pub(all) struct PreviewData {
  points : FixedArray[@wave.Point]
  trace : RawTrace
  meta : Take
  flags : FixedArray[@wave.Flag]
  start : Int32
  minimum : Double
  maximum : Double
  n : Int32
  fs : Double
}

///|
fn time_text(t : Double, digits~ : Int32 = 5) -> String {
  @format.time_label(t, digits)
}

///|
fn raw_curve(
  times : FixedArray[Double],
  values : FixedArray[Double],
  x : (Double) -> Double,
  y : (Double) -> Double,
  step : Bool,
) -> String {
  let path = StringBuilder()
  let mut drawing = false
  for i in 0..<Int32::min(times.length(), values.length()) {
    let v = values[i]
    if !v.is_finite() {
      drawing = false
      continue
    }
    let px = quantity(x(times[i]))
    let py = quantity(y(v))
    if drawing && step {
      path.write_string(" H" + px + " V" + py)
    } else {
      path.write_string((if drawing { " L" } else { "M" }) + px + " " + py)
    }
    drawing = true
  }
  path.to_string()
}

///|
fn preview_ticks(
  trace : RawTrace,
  times : FixedArray[Double],
  minimum : Double,
  maximum : Double,
  x : (Double) -> Double,
  y : (Double) -> Double,
  bottom : Double,
  height : Double,
) -> (@r.Node, @r.Node) {
  let (unit, suffix) = duration_unit((trace.right - trace.left) / 2.0)
  let marks = FixedArray::makei(3, fn(i) {
    let v = match i {
      0 => minimum
      1 => (minimum + maximum) / 2.0
      _ => maximum
    }
    let label = if v.abs() >= 1.0e4 || (v.abs() < 0.001 && v != 0.0) {
      @format.scientific(v, 1)
    } else {
      compact(v)
    }
    let rule = "M42 " + decimal(y(v)) + "H448"
    h("g", attrs().set("key", i), [
      axis_text(label, 36, y(v) + 3.0, "end"),
      svg_path(
        rule,
        attrs().set("stroke", "#324766").set("strokeDasharray", "3 3"),
      ),
    ])
  })
  let ticks = FixedArray::makei((times.length() + 2) / 3, fn(j) {
    let t = times[3 * j]
    let line = "M" + decimal(x(t)) + " 9V" + decimal(bottom)
    h("g", attrs().set("key", j), [
      svg_path(
        line,
        attrs().set("stroke", "#31435b").set("strokeDasharray", "3 4"),
      ),
      axis_text(compact((t - times[0]) / unit), x(t), bottom + 15.0, "middle"),
    ])
  })
  (
    @r.fragment([@r.fragment(marks), @r.fragment(ticks)]),
    axis_text("相对时间 (" + suffix + ")", 231, height - 3.0, "middle"),
  )
}

///|
fn duration_unit(seconds : Double) -> (Double, String) {
  for
    unit in [
      (1.0, "s"),
      (1.0e-3, "ms"),
      (1.0e-6, "µs"),
      (1.0e-9, "ns"),
      (1.0e-12, "ps"),
    ] {
    if seconds >= unit.0 {
      return unit
    }
  }
  (1.0e-15, "fs")
}

///|
fn capture_plot(
  v : PreviewData,
  index : Int32,
  select : (Int32) -> Unit,
  name : String,
) -> @r.Node {
  let t = v.trace
  let clock = t.clockTime.length() > 0
  let height = if clock { 212.0 } else { 172.0 }
  let bottom = if clock { 180.0 } else { 127.0 }
  let points = v.points
  let selected = points[index]
  let times = FixedArray::makei(points.length(), fn(i) { points[i].t })
  let values = FixedArray::makei(points.length(), fn(i) { points[i].raw })
  let raw = t.time.length() > 1
  let points_extent = @plot.extent(values)
  let ext = if raw { @plot.extent(t.value) } else { points_extent }
  let mut low = Double::min(points_extent.low, ext.low)
  let mut high = Double::max(points_extent.high, ext.high)
  if low == high {
    low -= 1.0
    high += 1.0
  }
  let levels = @plot.extent(t.clockValue)
  let min_clock = Double::min(levels.low, t.level)
  let max_clock = Double::max(levels.high, t.level)
  fn x(value : Double) -> Double {
    42.0 + 406.0 * (value - t.left) / (t.right - t.left)
  }
  fn y(value : Double) -> Double {
    22.0 + 89.0 * (high - value) / (high - low)
  }
  fn yc(value : Double) -> Double {
    148.0 +
    24.0 *
    (max_clock - value) /
    (if max_clock == min_clock { 1.0 } else { max_clock - min_clock })
  }
  fn inspect_sample(e : @r.Event) -> Unit {
    let bounds = e.box()
    let px = (e.client_x() - bounds.left) * 462.0 / bounds.width
    let mut best = 0
    for i in 1..<times.length() {
      if (x(times[i]) - px).abs() < (x(times[best]) - px).abs() {
        best = i
      }
    }
    select(best)
  }
  let heading = wrap("div", [
    wrap("span", [wrap("i", []), txt("采样值（" + t.units + "）")]),
    if clock {
      wrap("span", [wrap("i", []), txt(name)])
    } else {
      @r.empty()
    },
    plain(
      "em",
      "#" +
      ticks_text(v.start) +
      " – " +
      ticks_text(v.start + points.length() - 1),
    ),
  ])
  let props = attrs()
    .set("role", "img")
    .set("aria-label", "采样位置与时钟预览")
    .set("viewBox", "0 0 462 " + decimal(height))
    .set("onPointerMove", inspect_sample)
  let mask = h("clipPath", attrs().set("id", "import-box"), [
    box(407, bottom, at(42, 3)),
  ])
  let path = if raw {
    raw_curve(t.time, t.value, x, y, t.step)
  } else {
    raw_curve(times, values, x, y, t.units == "code")
  }
  let pen = attrs()
    .set("stroke", "#49a2ff")
    .set("strokeLinejoin", "round")
    .set("strokeWidth", "1.7")
    .set("fill", "none")
  let clk = if clock {
    let edges = FixedArray::makei(t.events.length(), fn(i) {
      let d = "M" + decimal(x(t.events[i])) + " 134V" + decimal(bottom)
      svg_path(
        d,
        attrs()
        .set("key", i)
        .set("stroke", "#e6ab5c")
        .set("strokeDasharray", "2 2"),
      )
    })
    let d = raw_curve(t.clockTime, t.clockValue, x, yc, t.clockStep)
    @r.fragment([
      svg_path(
        "M42 " + decimal(yc(t.level)) + "H448",
        attrs().set("stroke", "#a48248").set("strokeDasharray", "4 3"),
      ),
      svg_path(
        d,
        attrs()
        .set("stroke", "#ffc265")
        .set("strokeWidth", "1.35")
        .set("fill", "none"),
      ),
      @r.fragment(edges),
    ])
  } else {
    @r.empty()
  }
  let cursor = "M" + decimal(x(selected.t)) + " 6V" + decimal(bottom)
  let data = h("g", attrs().set("clipPath", "url(#import-box)"), [
    svg_path(path, pen),
    clk,
    svg_path(
      cursor,
      attrs().set("stroke", "#71f4d8").set("strokeDasharray", "3 2"),
    ),
  ])
  let dots = FixedArray::makei(points.length(), fn(i) {
    let color = if i == index { "white" } else { "#12233e" }
    dot(
      x(times[i]),
      y(values[i]),
      if i == index {
        4.5
      } else {
        3.1
      },
      attrs()
      .set("key", i)
      .set("fill", "#45e3cc")
      .set("stroke", color)
      .set("strokeWidth", 1.3),
    )
  })
  let label = if clock {
    label_at(
      "CLK",
      at(36, yc(t.level) + 3.0).set("textAnchor", "end").set("fill", "#ffc265"),
    )
  } else {
    @r.empty()
  }
  let (grid, axis_label) = preview_ticks(
    t, times, low, high, x, y, bottom, height,
  )
  let svg = h("svg", props, [
    wrap("defs", [mask]),
    grid,
    data,
    @r.fragment(dots),
    label,
    axis_label,
  ])
  let footer = wrap("footer", [
    plain(
      "span",
      "#" +
      ticks_text(v.start + index) +
      "　" +
      time_text(selected.t, digits=7),
    ),
    plain("b", compact(selected.raw, digits=7) + " " + t.units),
    plain("span", quantity(selected.v, digits=5) + " FS"),
  ])
  div("capture-plot", [heading, svg, footer])
}

///|
fn preview_seek(
  v : PreviewData,
  index : Int32,
  locked : Bool,
  select : (Int32) -> Unit,
  seek : (Int32) -> Unit,
) -> @r.Node {
  let length = v.points.length()
  let start = v.start
  let last = v.meta.count - length
  fn jump(target : Int32, offset : Int32) -> Unit {
    if locked {
      return
    }
    let next = Int32::max(0, Int32::min(last, target))
    select(offset)
    if next != start {
      seek(next)
    }
  }
  fn button(
    label : String,
    disabled : Bool,
    target : Int32,
    offset : Int32,
  ) -> @r.Node {
    let props = attrs()
      .set("disabled", disabled)
      .set("onClick", fn() { jump(target, offset) })
    h("button", props, [txt(label)])
  }
  let controls = wrap("div", [
    plain("span", "预览起点"),
    number_input(
      "预览起点",
      start.to_double(),
      fn(v) { jump(v.to_int(), 0) },
      min=0,
      max=last.to_double(),
      step="1",
    ),
    button("开头", start == 0, 0, 0),
    button("上一段", start == 0, start - length, 0),
    button("下一段", start == last, start + length, 0),
    button("末尾", start == last && index == length - 1, last, length - 1),
  ])
  let progress = decimal(
      100.0 * start.to_double() / Int32::max(1, last).to_double(),
    ) +
    "%"
  let slider = cls("scrub")
    .set("type", "range")
    .set("aria-label", "滑动预览")
    .set("style", attrs().set("--pct", progress))
    .set("title", "仅移动预览，保留取样与分析范围")
    .set("min", 0)
    .set("max", last)
    .set("value", start)
    .set("onChange", fn(e : @r.Event) {
      jump(numeric_value(e.value()).to_int(), 0)
    })
  let flags = if v.flags.length() > 0 {
    wrap(
      "div",
      FixedArray::makei(v.flags.length(), fn(i) {
        let flag = v.flags[i]
        let left = Int32::max(0, Int32::min(flag.index - length / 2, last))
        let p = attrs()
          .set("key", flag.title)
          .set("onClick", fn() { jump(left, flag.index - left) })
        h("button", p, [txt(flag.title + " #" + ticks_text(flag.index))])
      }),
    )
  } else {
    @r.empty()
  }
  let props = cls("capture-seek")
    .set("aria-label", "定位取样点")
    .set("disabled", locked)
  h("fieldset", props, [controls, h("input", slider, []), flags])
}

///|
fn preview_table(v : PreviewData) -> @r.Node {
  let columns = headers([
    "序号",
    "绝对时间",
    "输出 (" + v.trace.units + ")",
    "归一化 FS",
  ])
  let rows = FixedArray::makei(v.points.length(), fn(i) {
    let p = v.points[i]
    h("tr", attrs().set("key", i), [
      cell_text((v.start + i).to_string()),
      cell_text(time_text(p.t, digits=7)),
      cell_text(compact(p.raw, digits=7)),
      cell_text(quantity(p.v, digits=6)),
    ])
  })
  div("scroll-table tabular numeric", [table_body(columns, rows)])
}

///|
#export_name("capturePreview")
pub fn capture_preview(
  v : PreviewData,
  clock : String,
  description : String,
  deviation : Double,
  seek : (Int32) -> Unit,
  locked : Bool,
) -> @r.Node {
  let (pick, select) = @r.use_state(0)
  let (table, expand) = @r.use_state(false)
  let n = v.points.length()
  if n == 0 {
    return @r.empty()
  }
  let index = Int32::min(pick, n - 1)
  let title = div("capture-heading", [
    wrap("h3", [glyph("Activity"), txt("取样预览")]),
    h("span", cls("status-ready"), [glyph("CircleCheck"), txt("可分析")]),
  ])
  fn field(label : String, value : String) -> @r.Node {
    wrap("div", [plain("span", label), plain("b", value)])
  }
  let stats = div("capture-kpis", [
    field("采样频率", frequency(v.fs, digits=5)),
    field("有效样本", ticks_text(v.meta.count)),
    field("FFT 点数", ticks_text(v.n)),
  ])
  let meta = div("capture-rows", [
    field("分析信号", v.meta.signal),
    field("取样方式", description),
    field(
      "取样时段",
      time_text(v.meta.start) + " 至 " + time_text(v.meta.end),
    ),
    field(
      "归一化范围",
      compact(v.minimum, digits=5) +
      " 至 " +
      compact(v.maximum, digits=5) +
      " FS",
    ),
    if clock != "" {
      let label = if deviation < 0.00001 {
        "＜ 0.00001"
      } else {
        compact(deviation, digits=5)
      }
      field("最大周期偏差", label + " %")
    } else {
      @r.empty()
    },
  ])
  let hint = if v.trace.approx {
    div("capture-note", [
      glyph("Info"),
      txt("预览曲线已简化，取样与 FFT 使用完整数据。"),
    ])
  } else {
    @r.empty()
  }
  let warnings = FixedArray::makei(v.meta.warnings.length(), fn(i) {
    let w = v.meta.warnings[i]
    let style = if w.contains("空白列对") || w.contains("共同覆盖") {
      "capture-note "
    } else {
      "capture-note warn"
    }
    h("div", cls(style).set("key", i), [glyph("Info"), txt(w)])
  })
  let more = cls("plain capture-more")
    .set("aria-expanded", table)
    .set("onClick", fn() { expand(!table) })
  div("capture-result", [
    title,
    stats,
    capture_plot(v, index, select, clock),
    preview_seek(v, index, locked, select, seek),
    meta,
    hint,
    @r.fragment(warnings),
    h("button", more, [
      txt("查看这 " + n.to_string() + " 个取样值"),
      glyph("ChevronDown"),
    ]),
    if table {
      preview_table(v)
    } else {
      @r.empty()
    },
  ])
}
