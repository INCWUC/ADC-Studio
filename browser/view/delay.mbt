///|
pub(all) struct DelayData {
  rows : FixedArray[@bench.DelayRow]
  window : @bench.Plateau?
}

///|
pub(all) struct DelayTask {
  file_name : String
  name : String
  example : Bool
  description : String
  digital : Bool
  edge : Bool
  count : Int32
  period : Double
  frames : Int32
  plan : Applied
  busy : Bool
  error : String
  cancel : () -> Unit
  run : (Int32, @bench.Scan, (Int32) -> Unit, (DelayData) -> Unit) -> Unit
  apply : (Int32, Double) -> Unit
}

///|
fn ns(v : Double) -> Double {
  @format.significant(v * 1.0e9, 10)
}

///|
fn delay_label(r : @bench.DelayRow) -> String {
  if r.reason != "" {
    r.reason
  } else if r.transitions > 0 {
    "存在跳变"
  } else if r.changed.is_finite() && r.changed != 0.0 {
    "码字变化"
  } else {
    "可用"
  }
}

///|
fn delay_state(data : DelayData, i : Int32) -> String {
  if data.window is Some(win) {
    if i == win.pick {
      return "推荐"
    }
    if i >= win.lo && i <= win.hi {
      return "稳定"
    }
  }
  delay_label(data.rows[i])
}

///|
priv struct DelayChart {
  data : DelayData
  index : Int32
  choose : (Int32) -> Unit
}

///|
fn delay_chart(chart : DelayChart) -> @r.Node {
  let measured = @r.use_size()
  let w = if measured.size.width > 0.0 { measured.size.width } else { 680.0 }
  let holder = cls("delay-chart").set("ref", measured.node)
  let data = chart.data
  let rows = data.rows
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  for z in rows {
    if z.sndr.is_finite() {
      low = Double::min(low, z.sndr)
      high = Double::max(high, z.sndr)
    }
  }
  if !low.is_finite() || rows.length() < 2 {
    return h("div", holder, [
      div("lab-empty", [
        txt(
          "未得到有效频谱。请查看下方各点的失败原因并调整范围。",
        ),
      ]),
    ])
  }
  let lo = ((low - 1.0) / 5.0).floor() * 5.0
  let hi = ((high + 1.0) / 5.0).ceil() * 5.0
  let right = w - 18.0
  let width = right - 46.0
  let last = rows.length() - 1
  fn x(i : Int32) -> Double {
    46.0 + width * i.to_double() / last.to_double()
  }
  fn y(v : Double) -> Double {
    227.0 - 197.0 * (v - lo) / (hi - lo)
  }
  fn select(e : @r.Event) -> Unit {
    let relative = (e.client_x() - e.box().left - 46.0) / width
    let pos = clamp(relative, 0, 1) * last.to_double()
    (chart.choose)((pos + 0.5).floor().to_int())
  }
  let props = attrs()
    .set("role", "img")
    .set("aria-label", "延时与 SNDR 曲线")
    .set("viewBox", "0 0 " + decimal(w) + " 270")
    .set("onPointerDown", select)
  let (plateau, recommended, pick) = match data.window {
    Some(win) => {
      let rect = box(
        x(win.hi) - x(win.lo),
        197,
        at(x(win.lo), 30).set("fill", "var(--mint)"),
      )
      let mark = svg_path(
        "M" + decimal(x(win.pick)) + " 30V227",
        attrs().set("stroke", "var(--teal)").set("strokeDasharray", "4 3"),
      )
      (rect, mark, win.pick)
    }
    None => (@r.empty(), @r.empty(), -1)
  }
  let vertical = FixedArray::makei(6, fn(i) {
    let v = lo + i.to_double() * (hi - lo) / 5.0
    let path = "M46 " + decimal(y(v)) + "H" + decimal(right)
    h("g", attrs().set("key", i), [
      svg_path(
        path,
        attrs().set("stroke", "var(--grid)").set("strokeDasharray", "3 4"),
      ),
      axis_text(compact(v, digits=1), 37, y(v) + 4.0, "end"),
    ])
  })
  let ticks = Int32::min(last, if w < 480.0 { 4 } else { 6 })
  let horizontal = FixedArray::makei(ticks + 1, fn(i) {
    let k = ((i * last).to_double() / ticks.to_double() + 0.5).floor().to_int()
    let label = decimal(@format.significant(ns(rows[k].phase), 4))
    axis_text(label, x(k), 245, if i == ticks { "end" } else { "middle" })
  })
  let segments = FixedArray::makei(rows.length(), fn(i) {
      let z = rows[i]
      if !z.sndr.is_finite() {
        return ""
      }
      let op = if i == 0 || !rows[i - 1].sndr.is_finite() { "M" } else { "L" }
      op + decimal(x(i)) + " " + decimal(y(z.sndr))
    })
    .iter()
    .join(" ")
  let trace = svg_path(
    segments,
    attrs()
    .set("fill", "none")
    .set("stroke", "var(--trace-blue)")
    .set("strokeWidth", 2),
  )
  let marks = FixedArray::makei(rows.length(), fn(i) {
    let z = rows[i]
    let time = time_text(z.phase) + " · "
    if !z.sndr.is_finite() {
      let path = "M" + decimal(x(i) - 3.0) + " 224l6 6m0 -6l-6 6"
      let style = attrs()
        .set("key", i)
        .set("d", path)
        .set("stroke", "var(--orange)")
        .set("strokeWidth", "1.6")
      h("path", style, [plain("title", time + delay_label(z))])
    } else {
      let radius = if i == chart.index {
        5.0
      } else if i == pick {
        4.0
      } else if rows.length() > 90 {
        1.7
      } else {
        3.5
      }
      let color = if i == pick {
        "var(--teal)"
      } else if z.reason != "" || z.transitions > 0 {
        "var(--trace-orange)"
      } else {
        "var(--trace-blue)"
      }
      let style = attrs()
        .set("key", i)
        .set("cx", x(i))
        .set("cy", y(z.sndr))
        .set("r", radius)
        .set("stroke", "var(--paper)")
        .set("fill", color)
      h("circle", style, [
        plain("title", time + quantity(z.sndr) + " dB · " + delay_label(z)),
      ])
    }
  })
  let selected = svg_path(
    "M" + decimal(x(chart.index)) + " 30V227",
    attrs().set("stroke", "var(--blue-text)").set("strokeDasharray", "2 4"),
  )
  let svg = h("svg", props, [
    axis_text("SNDR (dB)", 46, 13, ""),
    plateau,
    @r.fragment(vertical),
    @r.fragment(horizontal),
    axis_text("取样延时 (ns)", (46.0 + right) / 2.0, 267, "middle"),
    trace,
    recommended,
    @r.fragment(marks),
    selected,
  ])
  h("div", holder, [svg])
}

///|
priv struct SweepSetup {
  start : Double
  end : Double
  step : Double
  tolerance : Double
  n : Int32
}

///|
fn delay_table_csv(io : DelayTask, o : SweepSetup, d : DelayData) -> Unit {
  let p = io.plan
  let rows : FixedArray[FixedArray[@report.Cell]] = FixedArray::makei(
    d.rows.length() + 1,
    fn(i) {
      if i == 0 {
        return [
          Text("Delay_ns"),
          Text("SNDR_dB"),
          Text("SFDR_dBc"),
          Text("ENOB_bit"),
          Text("Changed_pct"),
          Text("Transitions"),
          Text("Near_threshold"),
          Text("Status"),
          Text("Fs_Hz"),
          Text("N"),
          Text("Window"),
          Text("OSR"),
          Text("Frames"),
          Text("Start"),
          Text("Tolerance_dB"),
        ]
      }
      let v = d.rows[i - 1]
      [
        Numeric(ns(v.phase)),
        Numeric(v.sndr),
        Numeric(v.sfdr),
        Numeric(v.enob),
        Numeric(100.0 * v.changed),
        if v.transitions < 0 {
          Empty
        } else {
          Numeric(v.transitions.to_double())
        },
        if v.near < 0 {
          Empty
        } else {
          Numeric(v.near.to_double())
        },
        Text(delay_state(d, i - 1)),
        Numeric(p.fs),
        Numeric(o.n.to_double()),
        Text(p.win),
        Numeric(p.osr),
        Numeric(io.frames.to_double()),
        Numeric(p.start.to_double()),
        Numeric(o.tolerance),
      ]
    },
  )
  csv_file(io.name + "_delay.csv", rows)
}

///|
fn use_phase(
  io : DelayTask,
  n : Int32,
  z : @bench.DelayRow,
  label : String,
  style : String,
) -> @r.Node {
  let disabled = io.busy || !z.sndr.is_finite()
  let props = cls(style)
    .set("disabled", disabled)
    .set("onClick", fn() { (io.apply)(n, z.phase) })
  h("button", props, [txt(label), glyph("ArrowRight")])
}

///|
fn delay_verdict(io : DelayTask, o : SweepSetup, d : DelayData) -> @r.Node {
  let (state, icon, title, summary, action) = match d.window {
    Some(win) => {
      let pick = d.rows[win.pick]
      let left = time_text(d.rows[win.lo].phase)
      let right = time_text(d.rows[win.hi].phase)
      let margin = Int32::min(win.pick - win.lo, win.hi - win.pick).to_double() *
        (o.step * 1.0e-9)
      let title = "推荐延时 " +
        time_text(pick.phase) +
        " · SNDR " +
        quantity(pick.sndr) +
        " dB"
      let summary = "连续区间 " +
        left +
        " – " +
        right +
        "，距最近扫描边界 " +
        time_text(margin) +
        "。"
      (
        "good",
        "CheckCircle2",
        title,
        summary,
        use_phase(io, o.n, pick, "应用推荐延时", "button sm"),
      )
    }
    None =>
      (
        "caution",
        "TriangleAlert",
        "没有满足条件的稳定区间",
        "尝试缩小步长、增加记录长度或检查取样时钟和 FFT 范围。",
        @r.empty(),
      )
  }
  h("section", cls("card lab-bar verdict " + state), [
    div("lab-source", [
      glyph(icon),
      wrap("div", [plain("strong", title), plain("small", summary)]),
    ]),
    action,
  ])
}

///|
fn delay_rows(
  io : DelayTask,
  o : SweepSetup,
  d : DelayData,
  selected : Int32,
  choose : (Int32) -> Unit,
  table : @r.Ref[@r.Element],
) -> @r.Node {
  let chosen = d.rows[selected]
  let download = toolbar_action("plain", "Download", "导出扫描 CSV", fn() {
    delay_table_csv(io, o, d)
  })
  let selection = div("lab-selection", [
    txt(
      "选中 " +
      time_text(chosen.phase) +
      " · " +
      quantity(chosen.sndr) +
      " dB ",
    ),
    use_phase(io, o.n, chosen, "应用选中点", "plain"),
  ])
  let hint = if o.n > 64 &&
    d.rows.iter().any(fn(r) { r.reason.contains("不足") }) {
    note(
      "部分延时超出记录尾部。可减少每段 FFT 点数后重新扫描，或在仿真时多保存几个周期。",
    )
  } else {
    @r.empty()
  }
  let columns = if io.digital {
    headers([
      "延时 (ns)", "SNDR (dB)", "ENOB (bit)", "SFDR (dBc)", "码字变化率",
      "区间跳变数", "状态",
    ])
  } else {
    headers(["延时 (ns)", "SNDR (dB)", "ENOB (bit)", "SFDR (dBc)", "状态"])
  }
  let rows = FixedArray::makei(d.rows.length(), fn(i) {
    let r = d.rows[i]
    let style = if i == selected {
      "picked"
    } else if d.window is Some(w) && i >= w.lo && i <= w.hi {
      "plateau"
    } else {
      ""
    }
    let row = cls(style).set("key", i).set("onClick", fn() { choose(i) })
    let digital = if io.digital {
      let delta = if r.changed.is_finite() {
        quantity(100.0 * r.changed, digits=3) + "%"
      } else {
        "—"
      }
      @r.fragment([
        labeled_cell("码字变化率", delta),
        labeled_cell(
          "区间跳变数",
          if r.transitions < 0 {
            "—"
          } else {
            r.transitions.to_string()
          },
        ),
      ])
    } else {
      @r.empty()
    }
    h("tr", row, [
      wrap("td", [h("button", cls("plain"), [txt(decimal(ns(r.phase)))])]),
      labeled_cell("SNDR (dB)", quantity(r.sndr)),
      labeled_cell("ENOB (bit)", quantity(r.enob)),
      labeled_cell("SFDR (dBc)", quantity(r.sfdr)),
      digital,
      h("td", cls("lab-wrap").set("data-end", ""), [txt(delay_state(d, i))]),
    ])
  })
  let body = h(
    "div",
    cls("scroll-table readings delay-list").set("ref", table),
    [table_body(columns, rows)],
  )
  panel_view(
    "逐点结果",
    [selection, hint, body],
    extra="lab-table",
    action=download,
  )
}

///|
fn delay_controls(
  io : DelayTask,
  o : SweepSetup,
  count : Int32,
  invalid : String,
  done : Int32,
  change : (SweepSetup) -> Unit,
  launch : () -> Unit,
) -> @r.Node {
  let period = ns(io.period)
  let max_n = Int32::min(1048576, (io.count - io.plan.start) / io.frames)
  let frame = number_input(
    "扫描 FFT 点数",
    o.n.to_double(),
    fn(v) { change({ ..o, n: v.to_int(), }) },
    unit="× " + io.frames.to_string() + " 段",
    min=64,
    max=max_n.to_double(),
    step="1",
  )
  let inputs = div("lab-fields", [
    setting(
      "起始延时",
      o.start,
      fn(start) { change({ ..o, start, }) },
      unit="ns",
      min=if io.edge { -period } else { 0.0 },
      max=period,
    ),
    setting(
      "截止延时",
      o.end,
      fn(end) { change({ ..o, end, }) },
      unit="ns",
      min=0,
      max=period,
    ),
    setting(
      "延时步长",
      o.step,
      fn(step) { change({ ..o, step, }) },
      unit="ns",
      min=1.0e-12,
      max=period,
    ),
    setting(
      "平台容差",
      o.tolerance,
      fn(tolerance) { change({ ..o, tolerance, }) },
      unit="dB",
      min=0,
      max=10,
    ),
  ])
  let help = "默认沿用频谱分析的点数。若延时使末尾样本不足，可略减点数后重扫。各延时统一使用此值。"
  let status = "周期 " +
    time_text(period * 1.0e-9) +
    " · " +
    count.to_string() +
    " 个位置 · " +
    (if io.edge { "相对触发边沿" } else { "相对时间起点" })
  let message = if invalid == "" {
    @r.empty()
  } else {
    h("div", cls("error-text").set("role", "alert"), [txt(invalid)])
  }
  let start = if io.busy {
    toolbar_action(
      "button full-btn",
      "",
      "停止计算 · " + done.to_string() + "/" + count.to_string(),
      io.cancel,
    )
  } else {
    h(
      "button",
      cls("button primary full-btn")
      .set("disabled", invalid != "")
      .set("onClick", launch),
      [glyph("Play"), txt("开始扫描")],
    )
  }
  panel_view(
    "扫描设置",
    [
      inputs,
      tipped_input("每段 FFT 点数", help, frame),
      note(status),
      message,
      start,
    ],
    mark="ScanLine",
    extra="lab-controls",
  )
}

///|
fn delay_sweep(io : DelayTask) -> @r.Node {
  let period = ns(io.period)
  let initial : SweepSetup = {
    n: io.plan.n,
    start: 0,
    end: @format.significant(period * 0.9, 7),
    step: @format.significant(period / 40.0, 7),
    tolerance: 0.5,
  }
  let (o, set) = @r.use_state(initial)
  let blank : DelayData? = None
  let (data, finish) = @r.use_state(blank)
  let (done, progress) = @r.use_state(0)
  let (index, choose) = @r.use_state(0)
  let table = @r.element_ref()
  let plan : @bench.Scan = {
    start: o.start * 1.0e-9,
    end: o.end * 1.0e-9,
    step: o.step * 1.0e-9,
    tolerance: o.tolerance,
  }
  let count = @bench.delay_count(plan)
  let invalid = if count == 0 {
    "请设置正步长、3 至 201 个扫描点和 0 至 10 dB 容差。"
  } else if o.start <= -period || (!io.edge && o.start < 0.0) || o.end >= period {
    "延时必须小于触发周期。固定取样不支持负延时。"
  } else {
    ""
  }
  fn launch() -> Unit {
    finish(None)
    progress(0)
    (io.run)(o.n, plan, progress, fn(d) {
      finish(Some(d))
      choose(
        match d.window {
          Some(win) => win.pick
          None => 0
        },
      )
    })
  }
  @r.active(io.example && io.plan.n <= 65536, fn() {
    if invalid == "" {
      launch()
    }
    fn() { () }
  })
  fn change(choice : SweepSetup) -> Unit {
    (io.cancel)()
    finish(None)
    set(choice)
  }
  @r.effect_on([@r.dep(index), @r.dep(data)], fn() {
    if data is Some(_) {
      table.current.follow_selection(index)
    } else {
      fn() { () }
    }
  })
  let controls = delay_controls(io, o, count, invalid, done, change, launch)
  let tag = (if io.digital { "码字一致性" } else { "模拟幅值" }) +
    " · " +
    io.plan.win
  let display = match data {
    Some(result) => {
      let chart : DelayChart = { data: result, index, choose, }
      @r.fragment([
        @r.render(delay_chart, chart),
        div("lab-key", [
          plain("span", "扫描点"),
          plain("span", "跳变或异常"),
          plain("span", "稳定区间"),
        ]),
      ])
    }
    None if io.busy =>
      h(
        "progress",
        attrs().set("value", done).set("max", Int32::max(1, count)),
        [],
      )
    None =>
      div("lab-empty", [
        txt(
          "点击「开始扫描」对原始波形逐点取样。各点使用相同的 FFT 参数。",
        ),
      ])
  }
  let graph = panel_view(
    "延时与信噪失真比",
    [display],
    extra="lab-chart",
    action=h("span", cls("lab-tag"), [txt(tag)]),
  )
  let error = if io.error == "" {
    @r.empty()
  } else {
    h("div", cls("hint warning").set("role", "alert"), [txt(io.error)])
  }
  let results = match data {
    None => @r.empty()
    Some(result) =>
      @r.fragment([
        delay_verdict(io, o, result),
        delay_rows(io, o, result, index, choose, table),
      ])
  }
  let explanation = if io.digital {
    "比较相同序号的码字，检查两点间每一路的实际跳变。"
  } else {
    "模拟量仅比较频谱稳定性。"
  }
  let help = "至少连续 3 个有效点，基波频点一致，区间内 SNDR 极差不超过容差。" +
    explanation +
    " 在接近最佳平台最低值的区间中选最宽区间的中点。裕量受扫描范围和步长限制，请结合实际转换时序复核。"
  @r.fragment([div("lab-grid", [controls, graph]), error, results, note(help)])
}

///|
#export_name("delayPage")
pub fn delay_page(
  io : DelayTask,
  available : Bool,
  has_file : Bool,
  demo : Bool,
  toggle_demo : () -> Unit,
  open : (Bool) -> Unit,
) -> @r.Node {
  let metadata = io.description +
    " · " +
    frequency(io.plan.fs, digits=6) +
    " · " +
    ticks_text(io.plan.n) +
    " 点 × " +
    io.frames.to_string() +
    " · " +
    io.plan.win
  let sample = if io.example { plain("em", "合成示例") } else { @r.empty() }
  let source = div("lab-source", [
    h("span", cls("lab-icon"), [glyph("Clock3")]),
    wrap("div", [
      wrap("strong", [txt(io.file_name + " "), sample]),
      plain("small", metadata),
    ]),
  ])
  let buttons = div("lab-actions", [
    if available {
      toolbar_action(
        "button sm",
        "",
        if demo {
          "使用当前数据"
        } else {
          "切换示例"
        },
        toggle_demo,
      )
    } else {
      @r.empty()
    },
    if has_file {
      toolbar_action("button sm", "", "调整取样", fn() { open(true) })
    } else {
      @r.empty()
    },
    toolbar_action("button sm primary", "FileUp", "导入波形", fn() {
      open(false)
    }),
  ])
  let help = if available {
    @r.empty()
  } else {
    note(
      "当前频谱没有可重采样的原始波形，正在展示合成 EOC 示例。导入时请选择「时钟边沿」或「固定采样率」。",
    )
  }
  div("lab", [
    h("section", cls("card lab-bar"), [source, buttons]),
    help,
    delay_sweep(io),
  ])
}
