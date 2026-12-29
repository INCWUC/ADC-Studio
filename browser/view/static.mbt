///|
/// Inputs to a static analysis page. The identity token is small and
/// survives renames. No waveform buffer is retained by a selection.
pub(all) struct RecordInfo {
  token : @r.Opaque
  index : Int32
  label : String
  name : String
  demo : Bool
  length : Int32
  bits : Int32
}

///|
pub(all) struct StaticOptions {
  mode : String
  fit : String
  bits : Int32
  span : Double
  known : Bool
  peak : Double
  center : Double
  dnlLimit : Double
  inlLimit : Double
  offsetLimit : Double
  gainLimit : Double
  unit : String
}

///|
pub(all) struct CodePlot {
  x0 : Int32
  x1 : Int32
  left : Double
  right : Double
  width : Double
  svg : String
  x : (Int32) -> Double
}

///|
pub(all) struct StaticIO {
  source : RecordInfo
  sources : FixedArray[RecordInfo]
  linear : Bool
  has_range : Bool
  start : Int32
  end : Int32
  opts : StaticOptions
  defaults : StaticOptions
  change : (StaticOptions) -> Unit
  clear : () -> Unit
  notify : (String) -> Unit
  measure : (Int32, StaticOptions, Int32, Int32, Bool) -> @linearity.Density
  draw : (FixedArray[@linearity.Density], String, Bool, Bool, Bool) -> CodePlot
  download : (
    String,
    String,
    String,
    StaticOptions,
    FixedArray[@linearity.Density],
    String,
    Bool,
  ) -> Unit
}

///|
fn density_stats(r : @linearity.Density, o : StaticOptions) -> @r.Node {
  if o.mode == "dc" {
    let unit = o.unit
    let scale = match unit {
      "LSB" => 1.0
      "mV" => r.lsb * 1000.0
      _ => r.lsb * 1.0e6
    }
    return stats([
      reading("平均码", @format.short(r.mean, 3)),
      reading("标准差 σ", @format.short(r.sigma, 4), unit="LSB"),
      reading("等效噪声 RMS", @format.short(r.sigma * scale, 4), unit~),
      reading(
        "峰峰值",
        @format.short((r.last - r.first).to_double() * scale, 4),
        unit~,
      ),
    ])
  }
  let count = if r.dPeak.is_finite() && (r.qualified || r.suspect.length() > 0) {
    r.suspect.length().to_string()
  } else {
    "—"
  }
  stats([
    reading(
      if r.full {
        "DNL 峰值"
      } else {
        "局部 DNL"
      },
      @format.metric(r.dPeak, 3),
      unit="LSB",
    ),
    reading(
      if r.full {
        "INL 峰值"
      } else {
        "局部 INL"
      },
      @format.metric(r.iPeak, 3),
      unit="LSB",
    ),
    reading("疑似失码", count, unit="个"),
    reading(
      "内部未命中",
      if r.dPeak.is_finite() {
        r.empty.length().to_string()
      } else {
        "—"
      },
      unit="个",
    ),
  ])
}

///|
fn coverage(r : @linearity.Density, dc : Bool) -> String {
  if dc {
    if r.first == r.last {
      return "只命中一个码，分辨不出码内噪声。"
    }
    if r.first == 0 || r.last == r.count.length() - 1 {
      return "命中边界码，分布可能被截断。"
    }
    return "σ 使用全部命中码的总体标准差，等效电压按输入满量程换算。"
  }
  if !r.dPeak.is_finite() {
    return "覆盖的内部码不足，无法估计线性度。检查位宽或切换至直流模式。"
  }
  if !r.full {
    return "只覆盖 " +
      r.first.to_string() +
      "–" +
      r.last.to_string() +
      " 码。仅估计局部线性度，全量程指标需复核。"
  }
  let hits = @format.short(r.minExpected, 1)
  if !r.qualified {
    return "最少期望命中 " +
      hits +
      " 次，低于 " +
      @linearity.MIN_HITS.to_string() +
      " 次的初筛值。请增加样本并检查激励。"
  }
  "已覆盖两端，内部码最少期望命中 " + hits + " 次。"
}

///|
fn note(s : String) -> @r.Node {
  h("p", cls("lab-note"), [txt(s)])
}

///|
fn grade_pill(grade : String, label : String) -> @r.Node {
  h("span", cls("check-pill").set("data-grade", grade), [txt(label)])
}

///|
fn selected_codes(
  name : String,
  codes : FixedArray[Int32],
  seek : (Int32) -> Unit,
) -> @r.Node {
  let n = codes.length()
  if n == 0 {
    return @r.empty()
  }
  let links = FixedArray::makei(Int32::min(10, n), fn(i) {
    let k = codes[i]
    let p = cls("button sm").set("key", k).set("onClick", fn() { seek(k) })
    h("button", p, [txt("#" + k.to_string())])
  })
  div("lab-actions", [
    txt(name + " · " + @format.thousands(n.to_double())),
    @r.fragment(links),
  ])
}

///|
fn grade_panel(
  r : @linearity.Density,
  o : StaticOptions,
  seek : (Int32) -> Unit,
) -> @r.Node {
  let status = grade_pill(
    r.status,
    r.status + (if o.known { "" } else { " · 仅线性度" }),
  )
  let columns : FixedArray[@r.Node] = [
    plain("th", "指标"),
    plain("th", "测量值 · LSB"),
    plain("th", "绝对值上限"),
    plain("th", "判定"),
  ]
  let values = [
    ("DNL Max", r.dMax, o.dnlLimit),
    ("DNL Min", r.dMin, o.dnlLimit),
    ("INL Max", r.iMax, o.inlLimit),
    ("INL Min", r.iMin, o.inlLimit),
    ("偏移误差", r.offset, o.offsetLimit),
    ("增益误差", r.gain, o.gainLimit),
  ]
  let rows = FixedArray::makei(values.length(), fn(i) {
    let (name, v, limit) = values[i]
    let grade = (r.grade)(v, limit)
    h("tr", attrs().set("key", name), [
      cell_text(name),
      cell_text(@format.metric(v, 4)),
      cell_text("< " + @format.decimal(limit)),
      wrap("td", [grade_pill(grade, grade)]),
    ])
  })
  let text = if o.known {
    "转换点相对满量程下限。偏移用首个转换点，增益误差用首末转换跨度。"
  } else {
    "未知激励幅度时，转换电平按拟合线归一。填写实测激励参数后可估算偏移和增益误差。"
  }
  panel_view(
    "静态指标",
    [
      div("scroll-table numeric", [table_body(columns, rows)]),
      note(text),
      selected_codes("疑似失码", r.suspect, seek),
      selected_codes("异常码宽", r.wide, seek),
      selected_codes("未命中", r.empty, seek),
    ],
    mark="Table2",
    action=status,
  )
}

///|
fn labeled_cell(label : String, value : String) -> @r.Node {
  h("td", attrs().set("data-label", label), [txt(value)])
}

///|
fn code_table(
  r : @linearity.Density,
  g : CodePlot,
  k : Int32,
  dc : Bool,
  seek : (Int32) -> Unit,
) -> @r.Node {
  let n = r.count.length()
  let first = Int32::min(Int32::max(0, n - 9), Int32::max(0, k - 4))
  let labels = [
    "码字", "次数", "期望", "占比", "DNL", "INL", "转换电平",
  ]
  let columns = FixedArray::makei(if dc { 4 } else { 7 }, fn(i) {
    plain("th", labels[i])
  })
  let rows = FixedArray::makei(Int32::min(9, n), fn(j) {
    let i = first + j
    let props = cls(if k == i { "read-active" } else { "" })
      .set("key", i)
      .set("onClick", fn() { seek(i) })
    let cells : FixedArray[@r.Node] = [
      cell_text(i.to_string()),
      labeled_cell("次数", @format.thousands(r.count[i])),
      labeled_cell("期望", @format.short(r.expected[i], 2)),
      labeled_cell("占比", @format.short(r.percent[i], 4) + "%"),
      if dc {
        @r.empty()
      } else {
        labeled_cell("DNL", @format.metric(r.dnl[i], 4))
      },
      if dc {
        @r.empty()
      } else {
        labeled_cell("INL", @format.metric(r.inl[i], 4))
      },
      if dc {
        @r.empty()
      } else {
        labeled_cell("转换电平", @format.metric(r.transition[i], 4))
      },
    ]
    h("tr", props, cells)
  })
  let field = number_input(
    "定位码字",
    k.to_double(),
    fn(v) { seek(v.to_int()) },
    min=g.x0.to_double(),
    max=g.x1.to_double(),
    step="1",
  )
  panel_view(
    "逐码数据",
    [div("scroll-table readings code-list", [table_body(columns, rows)])],
    mark="Table2",
    action=field,
  )
}

///|
fn curve_at(r : @linearity.Density, view : String, k : Int32) -> Double {
  match view {
    "count" => r.count[k]
    "percent" => r.percent[k]
    "inl" => r.inl[k]
    "dnl" => r.dnl[k]
    _ =>
      if k < r.transition.length() {
        r.transition[k]
      } else {
        @double.not_a_number
      }
  }
}

///|
fn code_position(g : CodePlot, e : @r.Event) -> Int32 {
  let b = e.box()
  let x = (e.client_x() - b.left) / b.width * g.width
  let i = ((x - g.left) / (g.right - g.left) * (g.x1 - g.x0 + 1).to_double())
    .floor()
    .to_int() +
    g.x0
  Int32::min(g.x1, Int32::max(g.x0, i))
}

///|
fn code_read(
  r : @linearity.Density,
  k : Int32,
  dc : Bool,
  pin : Bool,
  lock : (Bool) -> Unit,
) -> @r.Node {
  let button = attrs().set("onClick", fn() { lock(!pin) })
  let other = if dc {
    @r.empty()
  } else {
    @r.fragment([
      plain("span", "DNL " + @format.metric(r.dnl[k], 3)),
      plain("span", "INL " + @format.metric(r.inl[k], 3)),
      plain(
        "span",
        "转换点 " + @format.metric(curve_at(r, "transition", k), 3) + " LSB",
      ),
    ])
  }
  div("code-read", [
    h("button", button, [
      txt((if pin { "已锁定 " } else { "码字 " }) + k.to_string()),
    ]),
    plain("span", @format.thousands(r.count[k]) + " 次"),
    plain("span", "期望 " + @format.short(r.expected[k], 2)),
    plain("span", @format.short(r.percent[k], 3) + "%"),
    other,
  ])
}

///|
fn static_key(title : String, idx : Int32, v : Double) -> @r.Node {
  let colors = [
    "var(--trace-blue)", "var(--trace-rose)", "var(--trace-teal)", "var(--trace-violet)",
    "var(--trace-orange)", "var(--muted)",
  ]
  let swatch = h(
    "i",
    attrs().set("style", attrs().set("background", colors[idx])),
    [],
  )
  h("span", cls("pvt-legend").set("key", idx), [
    swatch,
    txt(
      "#" + (idx + 1).to_string() + " " + title + " · " + @format.short(v, 3),
    ),
  ])
}

///|
fn segments(
  names : FixedArray[(String, String)],
  active : String,
  change : (String) -> Unit,
  small~ : Bool = false,
) -> @r.Node {
  let entries : FixedArray[SegmentItem] = FixedArray::makei(names.length(), fn(
    i,
  ) {
    let (key, title) = names[i]
    { key, label: txt(title), selected: key == active, }
  })
  segmented(entries, fn(i) { change(names[i].0) }, small)
}

///|
priv struct CodeView {
  graph : CodePlot
  list : FixedArray[@linearity.Density]
  label : String
  extra : Array[RecordInfo]
  current : String
  hist : Bool
  dc : Bool
  ideal : Bool
  pin : Bool
  k : Int32
}

///|
fn static_graph(
  v : CodeView,
  frame : @r.Ref[@r.Element],
  select : (String) -> Unit,
  show : (Bool) -> Unit,
  point : (Int32) -> Unit,
  lock : (Bool) -> Unit,
  notify : (String) -> Unit,
) -> @r.Node {
  let g = v.graph
  let k = v.k
  let r = v.list[0]
  let fullscreen = toolbar_action("plain", "Fullscreen", "全屏", fn() {
    frame.current.parent_fullscreen(fn() {
      notify("请使用浏览器全屏。")
    })
  })
  let picker = if v.hist {
    segments([("count", "计数"), ("percent", "占比")], v.current, select)
  } else {
    segments(
      [("dnl", "DNL"), ("inl", "INL"), ("transition", "转换电平")],
      v.current,
      select,
    )
  }
  let ref_switch = if v.hist || v.current == "transition" {
    toggle(if v.dc { "高斯拟合" } else { "理想参考" }, v.ideal, show)
  } else {
    @r.empty()
  }
  let props = cls("code-graph")
    .set("ref", frame)
    .set("tabIndex", 0)
    .set("aria-label", "逐码读数")
    .set("onKeyDown", fn(e : @r.Event) {
      let delta = match e.key() {
        "ArrowLeft" => -1
        "ArrowRight" => 1
        _ => 0
      }
      if delta != 0 {
        e.prevent_default()
        point(Int32::min(g.x1, Int32::max(g.x0, k + delta)))
        lock(true)
      }
    })
    .set("onPointerMove", fn(e : @r.Event) {
      if !v.pin {
        point(code_position(g, e))
      }
    })
    .set("onClick", fn(e : @r.Event) {
      point(code_position(g, e))
      lock(!v.pin)
    })
  let cursor = attrs().set(
    "left",
    @format.decimal(100.0 * (g.x)(k) / g.width) + "%",
  )
  // Only the drawing renderer generates this markup. Record names are
  // separate React text nodes in the legend, never inserted into the SVG.
  let image = h(
    "div",
    attrs().set("dangerouslySetInnerHTML", attrs().set("__html", g.svg)),
    [],
  )
  let trace_keys = if v.list.length() > 1 {
    div(
      "lab-actions",
      FixedArray::makei(v.list.length(), fn(i) {
        let title = if i == 0 { v.label } else { v.extra[i - 1].label }
        static_key(title, i, curve_at(v.list[i], v.current, k))
      }),
    )
  } else {
    @r.empty()
  }
  let details = coverage(r, v.dc) +
    (if v.hist && !v.dc {
      " 首尾命中码不参与码宽估计。"
    } else {
      " "
    })
  let title = if v.hist { "码密度分布" } else { "静态传输特性" }
  panel_view(
    title,
    [
      div("inline-actions", [picker, ref_switch]),
      h("div", props, [image, h("i", attrs().set("style", cursor), [])]),
      code_read(r, k, v.dc, v.pin, lock),
      trace_keys,
      note(details),
    ],
    mark="ChartColumn",
    action=fullscreen,
    extra="density-chart",
  )
}

///|
fn density_header(
  v : CodeView,
  o : StaticOptions,
  linear : Bool,
  fold : Bool,
  collapse : (Bool) -> Unit,
  scope : String,
) -> @r.Node {
  let r = v.list[0]
  let detail = @format.thousands(r.total) +
    " 个样本 · " +
    o.bits.to_string() +
    " bit · 1 LSB = " +
    @format.short(1.0e6 * r.lsb, 3) +
    " µV" +
    scope
  let source = div("lab-source", [
    h("span", cls("lab-icon"), [glyph("Activity")]),
    wrap("div", [plain("strong", v.label), plain("small", detail)]),
  ])
  let jump = cls("button sm").set(
    "href",
    if linear {
      "#hist"
    } else {
      "#linearity"
    },
  )
  let buttons = div("lab-actions", [
    toolbar_action(
      "button sm",
      "PanelRight",
      if fold {
        "显示设置"
      } else {
        "收起设置"
      },
      fn() { collapse(!fold) },
    ),
    h("a", jump, [
      txt(if linear { "码字直方图" } else { "线性度分析" }),
      glyph("ArrowRight"),
    ]),
  ])
  div("card lab-bar", [source, buttons])
}

///|
fn dropdown(
  label : String,
  items : FixedArray[(String, String)],
  value : String,
  change : (String) -> Unit,
) -> @r.Node {
  let entries : FixedArray[OptionItem] = FixedArray::makei(items.length(), fn(
    i,
  ) {
    { value: items[i].0, label: items[i].1, }
  })
  input_group(label, choice(entries, value, label, change, false))
}

///|
fn static_hint(demo : Bool, bits : Int32, o : StaticOptions) -> String {
  let prefix = if demo {
    "合成数据供算法演示。"
  } else if bits == 0 {
    "已将归一化幅值量化为码字。测量真实线性度请导入 ADC 输出码。"
  } else if bits != o.bits {
    "位宽与导入编码不一致，请复核。"
  } else {
    ""
  }
  prefix +
  (match o.mode {
    "dc" => "请使用稳定直流输入。"
    "ramp" => "请使用匀速慢斜坡，保持均匀取样。"
    _ => "请保证正弦相位分布均匀，避免相位点过少。"
  })
}

///|
fn static_controls(
  io : StaticIO,
  o : StaticOptions,
  patch : (StaticOptions) -> Unit,
  demo : Bool,
  choose : (Bool) -> Unit,
  range_toggle : @r.Node,
  reset : () -> Unit,
  clear_extra : () -> Unit,
) -> @r.Node {
  let dc = o.mode == "dc"
  let input = dropdown(
    "分析输入",
    [("0", "当前文件"), ("1", "合成示例")],
    if demo {
      "1"
    } else {
      "0"
    },
    fn(s) { choose(s == "1") },
  )
  let stimulus = dropdown(
    "激励类型",
    [
      ("ramp", "Ramp · 均匀慢斜坡"),
      ("sine", "Sine · 正弦码密度"),
      ("dc", "DC · 直流噪声"),
    ],
    o.mode,
    fn(mode) { patch({ ..io.opts, mode, }) },
  )
  let fit = if dc {
    @r.empty()
  } else {
    dropdown(
      "拟合方式",
      [("end", "端点拟合"), ("best", "最小二乘拟合")],
      o.fit,
      fn(fit) { patch({ ..io.opts, fit, }) },
    )
  }
  let units = if dc {
    dropdown(
      "噪声单位",
      [("LSB", "LSB"), ("mV", "mV"), ("µV", "µV")],
      o.unit,
      fn(unit) { patch({ ..io.opts, unit, }) },
    )
  } else if demo {
    @r.empty()
  } else {
    let inputs = if o.known {
      @r.fragment([
        setting(
          "激励峰值",
          o.peak,
          fn(peak) { patch({ ..io.opts, peak, }) },
          unit="V",
          min=1.0e-6,
          max=1.0e6,
        ),
        setting(
          "相对中点",
          o.center,
          fn(center) { patch({ ..io.opts, center, }) },
          unit="V",
          min=-1.0e6,
          max=1.0e6,
        ),
      ])
    } else {
      @r.empty()
    }
    @r.fragment([
      toggle("已知激励幅度与中点", o.known, fn(known) {
        patch({ ..io.opts, known, })
      }),
      inputs,
    ])
  }
  let bits = setting(
    "分辨率",
    o.bits.to_double(),
    fn(v) {
      clear_extra()
      patch({ ..io.opts, bits: v.to_int(), })
    },
    unit="bit",
    min=2,
    max=16,
    step="1",
  )
  let span = setting(
    "输入满量程",
    o.span,
    fn(span) { patch({ ..io.opts, span, }) },
    unit="Vpp",
    min=1.0e-6,
    max=1.0e6,
  )
  panel_view(
    "测量设置",
    [
      input,
      stimulus,
      range_toggle,
      fit,
      bits,
      span,
      units,
      div("hint", [txt(static_hint(demo, io.source.bits, o))]),
    ],
    reset~,
  )
}

///|
fn limits_panel(o : StaticOptions, patch : (StaticOptions) -> Unit) -> @r.Node {
  fn entry(
    label : String,
    value : Double,
    change : (Double) -> Unit,
  ) -> @r.Node {
    setting(label, value, change, unit="LSB", min=1.0e-6, max=1.0e6)
  }
  panel_view(
    "绝对值上限",
    [
      entry("DNL 上限", o.dnlLimit, fn(dnlLimit) { patch({ ..o, dnlLimit, }) }),
      entry("INL 上限", o.inlLimit, fn(inlLimit) { patch({ ..o, inlLimit, }) }),
      entry("偏移上限", o.offsetLimit, fn(offsetLimit) {
        patch({ ..o, offsetLimit, })
      }),
      entry("增益上限", o.gainLimit, fn(gainLimit) {
        patch({ ..o, gainLimit, })
      }),
    ],
    mark="SlidersHorizontal",
  )
}

///|
fn static_export(download : (String) -> Unit) -> @r.Node {
  let extensions = ["xlsx", "csv", "svg", "pdf", "png"]
  let actions = FixedArray::makei(extensions.length(), fn(i) {
    let ext = extensions[i]
    let label = if ext == "xlsx" { "Excel" } else { ext.to_upper() }
    h(
      "button",
      cls("button sm").set("key", ext).set("onClick", fn() { download(ext) }),
      [txt(label)],
    )
  })
  panel_view(
    "导出结果",
    [
      div("lab-actions", actions),
      note(
        "表格包含主数据逐码结果。图稿保留叠加曲线，PNG 为 600 dpi。",
      ),
    ],
    mark="Download",
    extra="code-exports",
  )
}

///|
fn comparison_options(
  items : Array[RecordInfo],
  extra : Array[RecordInfo],
  compare : (Array[@r.Opaque]) -> Unit,
) -> @r.Node {
  let labels = FixedArray::makei(items.length(), fn(i) {
    let s = items[i]
    let checked = extra.iter().any(fn(item) { @r.same(item.token, s.token) })
    fn toggle_record() -> Unit {
      let keys : Array[@r.Opaque] = []
      for item in extra {
        if !@r.same(item.token, s.token) {
          keys.push(item.token)
        }
      }
      if !checked {
        keys.push(s.token)
      }
      compare(keys)
    }
    let props = attrs()
      .set("type", "checkbox")
      .set("checked", checked)
      .set("disabled", extra.length() >= 5 && !checked)
      .set("onChange", toggle_record)
    h("label", cls("code-option").set("key", i), [
      h("input", props, []),
      txt(s.label),
    ])
  })
  panel_view(
    "工况对比",
    [
      note(
        "依次导入同激励的不同工况，从会话中勾选最多 5 组对照数据。",
      ),
      @r.fragment(labels),
    ],
    mark="Layers",
  )
}

///|
/// All displayed metrics, the cursor and exported curves use the same
/// immutable option record. A cursor movement does not rebuild histograms.
#export_name("staticPage")
pub fn static_page(io : StaticIO) -> @r.Node {
  let src = io.source
  let (demo, choose) = @r.use_state(src.demo && !io.has_range)
  let (view, select) = @r.use_state(if io.linear { "dnl" } else { "count" })
  let (fold, collapse) = @r.use_state(false)
  let (ideal, show) = @r.use_state(true)
  let (cursor, point) = @r.use_state(-1)
  let (pin, lock) = @r.use_state(false)
  let (all, use_all) = @r.use_state(false)
  let initial : Array[@r.Opaque] = []
  let (keys, compare) = @r.use_state(initial)
  let frame = @r.use_size()
  let o = @r.memo_all([@r.dep(demo), @r.dep(io.opts)], fn() {
    if demo {
      { ..io.opts, known: true, peak: io.opts.span * 0.52, center: 0, }
    } else {
      io.opts
    }
  })
  let dc = o.mode == "dc"
  let hist = dc || !io.linear
  let current = if hist {
    if view == "percent" {
      "percent"
    } else {
      "count"
    }
  } else if view == "count" || view == "percent" {
    "dnl"
  } else {
    view
  }
  let range = !demo && !all && io.has_range
  let start = if range { io.start } else { 0 }
  let end = if range { io.end } else { src.length }
  let options = @r.memo_all(
    [@r.dep(io.sources), src.token, @r.dep(o.bits), @r.dep(end), @r.dep(range)],
    fn() {
      let options : Array[RecordInfo] = []
      for record in io.sources {
        if !record.demo &&
          !@r.same(record.token, src.token) &&
          (record.bits == 0 || record.bits == o.bits) &&
          (!range || record.length >= end) {
          options.push(record)
        }
      }
      options
    },
  )
  let extra = @r.memo_all([@r.dep(options), @r.dep(keys)], fn() {
    let records : Array[RecordInfo] = []
    for key in keys {
      for record in options {
        if @r.same(record.token, key) {
          records.push(record)
          break
        }
      }
    }
    records
  })
  let list = @r.memo_all(
    [
      @r.dep(src),
      @r.dep(o),
      @r.dep(demo),
      @r.dep(extra),
      @r.dep(start),
      @r.dep(end),
      @r.dep(range),
    ],
    fn() {
      FixedArray::makei(if demo { 1 } else { extra.length() + 1 }, fn(i) {
        if i == 0 {
          (io.measure)(
            if demo {
              -2
            } else {
              -1
            },
            o,
            start,
            end,
            src.bits == o.bits,
          )
        } else {
          let record = extra[i - 1]
          (io.measure)(
            record.index,
            o,
            start,
            if range {
              end
            } else {
              record.length
            },
            true,
          )
        }
      })
    },
  )
  let r = list[0]
  let label = if demo {
    "合成示例 · " + o.mode.to_upper()
  } else {
    src.label
  }
  let narrow = frame.size.width < 510.0
  let graph = @r.memo_all(
    [@r.dep(list), @r.dep(current), @r.dep(dc), @r.dep(ideal), @r.dep(narrow)],
    fn() { (io.draw)(list, current, dc, ideal, narrow) },
  )
  let code = if cursor >= 0 {
    cursor
  } else if dc {
    (r.mean + 0.5).floor().to_int()
  } else if r.suspect.length() > 0 {
    r.suspect[0]
  } else if r.wide.length() > 0 {
    r.wide[0]
  } else {
    (r.lo + r.hi + 1) / 2
  }
  let k = Int32::min(graph.x1, Int32::max(graph.x0, code))
  fn seek(i : Int32) -> Unit {
    point(i)
    lock(true)
  }
  fn patch(next : StaticOptions) -> Unit {
    (io.change)(next)
    point(-1)
  }
  let screen : CodeView = {
    graph,
    list,
    label,
    extra,
    current,
    hist,
    dc,
    ideal,
    pin,
    k,
  }
  let details = static_graph(
    screen,
    frame.node,
    select,
    show,
    point,
    lock,
    io.notify,
  )
  let main = div("tool-main", [
    density_stats(r, o),
    details,
    if dc {
      @r.empty()
    } else {
      grade_panel(r, o, seek)
    },
    code_table(r, graph, k, dc, seek),
  ])
  let controls = if fold {
    @r.empty()
  } else {
    fn reset() -> Unit {
      let bits = if src.bits == 0 {
        10
      } else {
        Int32::min(16, Int32::max(2, src.bits))
      }
      patch({ ..io.defaults, bits, })
      compare([])
    }
    fn use_example(active : Bool) -> Unit {
      choose(active)
      compare([])
      point(-1)
    }
    let buttons = if !demo && io.has_range {
      div("lab-actions", [
        toolbar_action(
          "plain",
          "",
          if all {
            "使用游标区间"
          } else {
            "使用全部样本"
          },
          fn() {
            use_all(!all)
            compare([])
          },
        ),
        toolbar_action("plain", "", "清除选区", io.clear),
      ])
    } else {
      @r.empty()
    }
    fn download(ext : String) -> Unit {
      (io.download)(
        ext,
        if demo {
          "ADC_demo"
        } else {
          src.name
        },
        label,
        o,
        list,
        current,
        ideal,
      )
    }
    div("tool-controls", [
      static_controls(io, o, patch, demo, use_example, buttons, reset, fn() {
        compare([])
      }),
      static_export(download),
      if dc {
        @r.empty()
      } else {
        limits_panel(io.opts, patch)
      },
      comparison_options(if demo { [] } else { options }, extra, compare),
    ])
  }
  let span = if range {
    " · 区间 [" + start.to_string() + ", " + end.to_string() + ")"
  } else {
    ""
  }
  div("stack density", [
    density_header(screen, o, io.linear, fold, collapse, span),
    div(if fold { "stack" } else { "tool-layout" }, [main, controls]),
  ])
}
