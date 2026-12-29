///|
/// The editable FFT form is distinct from the applied Measurement. Keep
/// sentinels local to this form so existing project records retain their
/// optional fields when the user changes only one setting.
pub(all) struct FftForm {
  fs : Double
  n : Int32
  win : String
  osr : Double
  nh : Int32
  start : Int32
  frames : Int32
  search : String
  fin : Double
  dcBins : Int32
  radius : Int32
}

///|
pub(all) struct PreviousAverage {
  index : Int32
  start : Int32
  frames : Int32
  n : Int32
}

///|
pub(all) struct AnalyzerIO {
  a : Measurement
  form : FftForm
  dirty : Bool
  message : String
  length : Int32
  source_osr : Double
  back : PreviousAverage
  warn : String
  capture : @r.Node
  metrics : @r.Node
  shortcut : @r.Node
  detail : ((Int32, String) -> Unit) -> @r.Node
  frames : ((Int32) -> Unit) -> @r.Node
  spectrum : (Focus?, Int32, Bool, Bool, Bool) -> @r.Node
  compare : Int32
  compared : Bool
  candidates : () -> FixedArray[OptionItem]
  choose : (Int32) -> Unit
  windows : FixedArray[OptionItem]
  searches : FixedArray[OptionItem]
  inspect : (Int32) -> Unit
  average : () -> Unit
  activate : (Int32) -> Unit
  patch : (@r.Props) -> Unit
  analyze : () -> Unit
  reset : () -> Unit
  discard : () -> Unit
  seven : () -> Unit
  notify : (String) -> Unit
}

///|
fn preset_osr(value : Double) -> Bool {
  for i in 0..<=9 {
    if value == (1 << i).to_double() {
      return true
    }
  }
  false
}

///|
fn frame_return(io : AnalyzerIO) -> @r.Node {
  let previous = io.back
  if previous.index < 0 {
    return @r.empty()
  }
  let p = io.a.p
  let index = previous.index
  let report = if p.start == previous.start + index * previous.n &&
    p.n == previous.n {
    "正在查看第 " +
    (index + 1).to_string() +
    " 段频谱 · 共 " +
    previous.frames.to_string() +
    " 段"
  } else {
    "已调整单段设置"
  }
  let text = report + (if io.dirty { " · 请先应用设置" } else { "" })
  let prev = cls("plain")
    .set("disabled", io.dirty || index == 0)
    .set("onClick", fn() { (io.inspect)(index - 1) })
  let next = cls("plain")
    .set("disabled", io.dirty || index + 1 >= previous.frames)
    .set("onClick", fn() { (io.inspect)(index + 1) })
  let back = cls("button sm")
    .set("disabled", io.dirty)
    .set("onClick", io.average)
  h("div", cls("hint frame-return").set("data-manual-view", "frames"), [
    plain("span", text),
    div("frame-nav", [
      h("button", prev, [txt("上一段")]),
      h("button", next, [txt("下一段")]),
      h("button", back, [txt("返回分段平均")]),
    ]),
  ])
}

///|
fn fft_links(io : AnalyzerIO) -> @r.Node {
  let p = io.a.p
  let available = Int32::min(8, (io.length - p.start) / p.n)
  let toggle_frames = if io.a.frames > 1 {
    let action = cls("plain check-frames")
      .set("disabled", io.dirty)
      .set("onClick", fn() { (io.activate)(1) })
    h("button", action, [glyph("Layers"), txt("退出分段平均")])
  } else if available > 1 && io.back.index < 0 {
    let title = if io.dirty {
      "请先应用已修改的设置"
    } else {
      "从当前起点分段平均。可在高级设置修改段数"
    }
    let p = cls("plain check-frames")
      .set("disabled", io.dirty)
      .set("title", title)
      .set("onClick", fn() { (io.activate)(available) })
    h("button", p, [
      glyph("Layers"),
      txt("检查 " + available.to_string() + " 段"),
    ])
  } else {
    @r.empty()
  }
  fn link(id : String, name : String, icon : String) -> @r.Node {
    h("a", attrs().set("href", "#" + id), [glyph(icon), txt(name)])
  }
  div("lab-links", [
    toggle_frames,
    link("tones", "多音与互调", "AudioLines"),
    link("decimate", "数字抽取", "Filter"),
    link("delay", "采样延时扫描", "Timer"),
    link("pvt", "PVT 批量分析", "Files"),
    link("paper", "论文绘图", "DraftingCompass"),
    io.shortcut,
  ])
}

///|
fn fft_information(io : AnalyzerIO) -> @r.Node {
  let a = io.a
  let p = a.p
  let range = ticks_text(p.start) +
    " – " +
    ticks_text(p.start + a.x.length() - 1)
  let slope = if a.slope.is_finite() {
    quantity(a.slope, digits=1) + " dB/dec"
  } else {
    "—"
  }
  let readings = [
    ("基波频率", frequency(a.signalHz, digits=5)),
    ("分析带宽", frequency(p.fs / p.osr / 2.0)),
    ("频率分辨率", frequency(a.df)),
    ("噪声谱斜率", slope),
    ("采样时长", @format.time_label(a.x.length().to_double() / p.fs, 5)),
    ("有效区间", range),
    ("可用样本", ticks_text(io.length)),
  ]
  let rows = FixedArray::makei(readings.length(), fn(i) {
    let (name, v) = readings[i]
    h("div", attrs().set("key", name), [plain("dt", name), plain("dd", v)])
  })
  panel_view(
    "采样信息",
    [wrap("dl", rows)],
    mark="Activity",
    extra="reading",
  )
}

///|
fn fft_length(io : AnalyzerIO, exact : Bool, edit : (Bool) -> Unit) -> @r.Node {
  let p = io.form
  let limit = Int32::min(1048576, io.length)
  fn set(n : Double) -> Unit {
    (io.patch)(attrs().set("n", n.to_int()))
  }
  if exact {
    let button = attrs()
      .set("type", "button")
      .set("aria-label", "切换点数列表")
      .set("onClick", fn() { edit(false) })
    return div("custom-n", [
      number_input(
        "自定义 FFT 点数",
        p.n.to_double(),
        set,
        min=64,
        max=limit.to_double(),
        step="1",
      ),
      h("button", button, [glyph("ChevronDown")]),
    ])
  }
  let lengths : Array[Int32] = []
  let mut n = 64
  while n <= limit {
    lengths.push(n)
    n *= 2
  }
  if !lengths.contains(p.n) {
    lengths.push(p.n)
  }
  if io.length <= 1048576 && !lengths.contains(io.length) {
    lengths.push(io.length)
  }
  lengths.sort()
  let items : FixedArray[OptionItem] = FixedArray::makei(lengths.length() + 1, fn(
    i,
  ) {
    if i == lengths.length() {
      return { value: "-1", label: "自定义点数…", }
    }
    let size = lengths[i]
    let suffix = if size == io.length && (size & (size - 1)) != 0 {
      " · 全部"
    } else {
      ""
    }
    { value: size.to_string(), label: ticks_text(size) + suffix, }
  })
  choice(
    items,
    p.n.to_string(),
    "FFT 点数",
    fn(v) { if v == "-1" { edit(true) } else { set(numeric_value(v)) } },
    false,
  )
}

///|
fn tipped_input(name : String, help : String, child : @r.Node) -> @r.Node {
  form_field(name, hint_icon(help), child)
}

///|
fn fft_band(io : AnalyzerIO, custom : Bool) -> @r.Node {
  let p = io.form
  let control = if custom {
    let value = @format.significant(p.fs / 2.0 / p.osr / 1.0e3, 11)
    number_input(
      "分析带宽",
      value,
      fn(v) { (io.patch)(attrs().set("osr", p.fs / (2.0e3 * v))) },
      unit="kHz",
      min=1.0e-12,
      max=p.fs / 2.0e3,
    )
  } else {
    let options : FixedArray[OptionItem] = FixedArray::makei(10, fn(i) {
      let value = (1 << i).to_string()
      { value, label: if i == 0 { "1×  (Nyquist)" } else { value + "×" }, }
    })
    choice(
      options,
      @format.decimal(p.osr),
      "过采样率 OSR",
      fn(s) { (io.patch)(attrs().set("osr", numeric_value(s))) },
      false,
    )
  }
  let title = if custom { "分析带宽" } else { "过采样率 OSR" }
  tipped_input(
    title, "动态指标只积分至采样频率除以 2 × OSR。OSR = 1 时分析全部奈奎斯特带宽。",
    control,
  )
}

///|
fn frame_position(io : AnalyzerIO) -> @r.Node {
  let p = io.form
  let needed = p.n * p.frames
  fn set_start(start : Int32) -> Unit {
    (io.patch)(attrs().set("start", start))
  }
  let first = attrs()
    .set("type", "button")
    .set("onClick", fn() { set_start(0) })
  let last = attrs()
    .set("type", "button")
    .set("disabled", io.length < needed)
    .set("onClick", fn() { set_start(Int32::max(0, io.length - needed)) })
  let count = Int32::max(
    p.frames,
    Int32::max(1, Int32::min(128, (io.length - p.start) / p.n)),
  )
  let choices : FixedArray[OptionItem] = FixedArray::makei(count, fn(i) {
    let k = (i + 1).to_string()
    { value: k, label: k + " 段 · " + ticks_text((i + 1) * p.n) + " 点", }
  })
  let list = choice(
    choices,
    p.frames.to_string(),
    "功率平均段数",
    fn(v) { (io.patch)(attrs().set("frames", numeric_value(v).to_int())) },
    false,
  )
  @r.fragment([
    input_group(
      "起始样本（从 0 计）",
      number_input(
        "起始样本",
        p.start.to_double(),
        fn(v) { set_start(v.to_int()) },
        min=0,
        max=(io.length - 1).to_double(),
        step="1",
      ),
    ),
    div("fft-position", [
      h("button", first, [txt("从头取样")]),
      h("button", last, [txt("取最后一段")]),
    ]),
    tipped_input(
      "功率平均段数", "将连续数据切分为多个等长且不重叠的区间，按频点平均线性功率。可选 1 至 128 段，受当前点数与起点限制。",
      list,
    ),
  ])
}

///|
fn harmonics_setup(io : AnalyzerIO) -> @r.Node {
  let p = io.form
  let mode = choice(
    io.searches,
    p.search,
    "基波识别",
    fn(v) {
      let fin = if p.fin.is_finite() { p.fin } else { io.a.tones[0].freq }
      (io.patch)(attrs().set("search", v).set("fin", fin))
    },
    false,
  )
  let manual = if p.search == "manual" {
    let fin = if p.fin.is_finite() {
      @format.significant(p.fin / 1.0e3, 12)
    } else {
      0.0
    }
    setting(
      "输入频率",
      fin,
      fn(v) { (io.patch)(attrs().set("fin", v * 1.0e3)) },
      min=0,
      max=p.fs / 2.0e3,
      unit="kHz",
    )
  } else {
    @r.empty()
  }
  let dc = number_input(
    "直流保护点数",
    p.dcBins.to_double(),
    fn(v) { (io.patch)(attrs().set("dcBins", v.to_int())) },
    min=0,
    max=p.n.to_double() / 2.0,
    step="1",
    unit="bins",
  )
  let default_width = if p.win == "Rectangular" {
    0
  } else {
    @dsp.window_coefficients(p.win).length()
  }
  let radii : FixedArray[OptionItem] = FixedArray::makei(18, fn(i) {
    let value = (i - 1).to_string()
    {
      value,
      label: if i == 0 {
        "自动 · ±" + default_width.to_string()
      } else {
        "± " + value + " bins"
      },
    }
  })
  let width = choice(
    radii,
    p.radius.to_string(),
    "谱线积分半宽",
    fn(v) {
      let patch = if v == "-1" {
        attrs().unset("radius")
      } else {
        attrs().set("radius", numeric_value(v).to_int())
      }
      (io.patch)(patch)
    },
    false,
  )
  let orders = FixedArray::makei(11, fn(i) {
    let v = (i + 2).to_string()
    (v, v)
  })
  @r.fragment([
    input_group("基波识别", mode),
    manual,
    tipped_input(
      "直流保护点数", "除 DC 外，再排除最低的若干交流频点。实际积分从下一个频点开始。",
      dc,
    ),
    tipped_input(
      "谱线积分半宽", "基波、谐波和杂散的中心频点左右各取多少个频点。",
      width,
    ),
    dropdown("最高谐波阶数", orders, p.nh.to_string(), fn(v) {
      (io.patch)(attrs().set("nh", numeric_value(v).to_int()))
    }),
  ])
}

///|
priv struct ViewOptions {
  depth : Int32
  custom : Bool
  marks : Bool
  floor : Bool
  band : Bool
  expanded : Bool
  exact : Bool
}

///|
fn default_view(osr : Double) -> ViewOptions {
  {
    depth: 160,
    custom: !preset_osr(osr),
    marks: true,
    floor: false,
    band: false,
    expanded: false,
    exact: false,
  }
}

///|
fn advanced(
  io : AnalyzerIO,
  v : ViewOptions,
  set : (ViewOptions) -> Unit,
) -> @r.Node {
  let bandwidth = toggle("按带宽设置", v.custom, fn(custom) {
    set({ ..v, custom, })
    if !custom && !preset_osr(io.form.osr) {
      (io.patch)(attrs().set("osr", 1))
    }
  })
  let compare = choice(
    (io.candidates)(),
    io.compare.to_string(),
    "叠加对照",
    fn(s) { (io.choose)(numeric_value(s).to_int()) },
    false,
  )
  let overlay = tipped_input(
    "叠加对照", "用相同采样率、点数和窗函数绘制另一条曲线。默认示例含一个额外的工艺角模拟数据集。",
    compare,
  )
  let depths = FixedArray::makei(5, fn(i) {
    let s = (80 + i * 40).to_string()
    (s, s + " dB")
  })
  let depth = dropdown("图表动态范围", depths, v.depth.to_string(), fn(
    x,
  ) {
    set({ ..v, depth: numeric_value(x).to_int(), })
  })
  let warning = if io.compare > 0 && !io.compared {
    div("small-note", [
      txt("对照的采样率或数据长度不匹配，请重新选择。"),
    ])
  } else {
    @r.empty()
  }
  div("extra-settings", [
    bandwidth,
    frame_position(io),
    harmonics_setup(io),
    overlay,
    depth,
    warning,
  ])
}

///|
fn fft_editor(
  io : AnalyzerIO,
  v : ViewOptions,
  set : (ViewOptions) -> Unit,
) -> @r.Node {
  let p = io.form
  fn reset() -> Unit {
    (io.reset)()
    set({ ..default_view(io.source_osr), expanded: v.expanded, })
    (io.choose)(0)
    (io.notify)("已恢复数据源的默认设置")
  }
  let rate = number_input(
    "采样频率",
    @format.significant(p.fs / 1.0e6, 12),
    fn(fs) { (io.patch)(attrs().set("fs", fs * 1.0e6)) },
    min=1.0e-9,
    max=1.0e8,
    unit="MHz",
  )
  let sampling = tipped_input(
    "采样频率", "每秒采样次数。修改采样率会改变 FFT 频率刻度，保留导入时间戳。如需重采样，请点击「重新取样」。",
    rate,
  )
  let size = fft_length(io, v.exact, fn(exact) { set({ ..v, exact, }) })
  let window = choice(
    io.windows,
    p.win,
    "窗函数",
    fn(s) { (io.patch)(attrs().set("win", s).unset("radius")) },
    false,
  )
  let group = if v.expanded { "more-settings open" } else { "more-settings " }
  let more = cls(group)
    .set("type", "button")
    .set("aria-expanded", v.expanded)
    .set("onClick", fn() { set({ ..v, expanded: !v.expanded, }) })
  let options = div("options", [
    toggle("标注谐波", v.marks, fn(marks) { set({ ..v, marks, }) }),
    toggle("显示噪声底", v.floor, fn(floor) { set({ ..v, floor, }) }),
    if io.a.p.osr > 1.0 {
      toggle("仅显示带内", v.band, fn(band) { set({ ..v, band, }) })
    } else {
      @r.empty()
    },
  ])
  let pending = if io.dirty {
    let cancel = cls("plain")
      .set("type", "button")
      .set("onClick", fn() {
        (io.discard)()
        set({ ..v, custom: !preset_osr(io.a.p.osr), })
      })
    div("pending-fft", [
      plain("span", "图表与导出仍用上次结果"),
      h("button", cancel, [txt("撤销修改")]),
    ])
  } else {
    @r.empty()
  }
  let invalid = io.message != ""
  let error = if invalid {
    h("div", cls("error-text").set("role", "alert"), [txt(io.message)])
  } else {
    @r.empty()
  }
  let submit = cls("button primary full-btn")
    .set("type", "submit")
    .set("disabled", invalid)
  let run = h("button", submit, [
    @r.component("Play", attrs().set("fill", "currentColor"), []),
    txt(if io.dirty { "应用并分析" } else { "运行分析" }),
  ])
  fn apply(e : @r.Event) -> Unit {
    e.prevent_default()
    if !invalid {
      (io.analyze)()
      let frames = if p.frames > 1 {
        " · " + p.frames.to_string() + " 段平均"
      } else {
        ""
      }
      (io.notify)("已完成 " + ticks_text(p.n) + " 点 FFT 分析" + frames)
    }
  }
  let form = h("form", attrs().set("onSubmit", apply), [
    sampling,
    input_group("FFT 点数", size),
    input_group("窗函数", window),
    fft_band(io, v.custom),
    h("button", more, [txt("高级设置"), glyph("ChevronDown")]),
    if v.expanded {
      advanced(io, v, set)
    } else {
      @r.empty()
    },
    options,
    pending,
    error,
    run,
  ])
  let style = if v.expanded { "params advanced-open" } else { "params" }
  panel_view(
    if io.dirty {
      "分析设置 · 未应用"
    } else {
      "分析设置"
    },
    [form],
    extra=style,
    reset~,
  )
}

///|
#export_name("analyzer")
pub fn analyzer(io : AnalyzerIO) -> @r.Node {
  let a = io.a
  let (v, set) = @r.use_state(default_view(io.form.osr))
  let blank : Focus? = None
  let (focus, locate) = @r.use_state(blank)
  @r.effect_on([@r.dep(a)], fn() {
    if !preset_osr(a.p.osr) || v.band {
      set({ ..v, custom: v.custom || !preset_osr(a.p.osr), band: false, })
    }
    locate(None)
    fn() { () }
  })
  fn jump(bin : Int32, title : String) -> Unit {
    if bin > a.last {
      set({ ..v, band: false, })
    }
    locate(Some({ bin, title, }))
  }
  let invalid = if a.reason != "" {
    div("hint warning", [glyph("AlertTriangle"), txt(io.warn)])
  } else {
    @r.empty()
  }
  let switch_window = if !io.dirty &&
    a.reason == "" &&
    (a.leakage || a.offsetBins > 0.06) &&
    a.p.win != "BH7" &&
    a.peak > 7 + a.dcBins &&
    a.peak + 7 <= a.last {
    let button = attrs().set("onClick", fn() {
      (io.seven)()
      (io.notify)("已切换至七项 Blackman-Harris 并重新计算")
    })
    div("hint leakage-action", [
      glyph("Info"),
      plain(
        "span", "主峰可能存在频谱泄漏，建议核对相干采样，或使用七项窗。",
      ),
      h("button", button, [txt("应用七项窗")]),
    ])
  } else {
    @r.empty()
  }
  let frames = if a.frames > 1 { (io.frames)(io.inspect) } else { @r.empty() }
  let graph = (io.spectrum)(focus, v.depth, v.marks, v.floor, v.band)
  let main = div("monitor-main", [
    graph,
    fft_links(io),
    invalid,
    switch_window,
    frames,
    (io.detail)(jump),
  ])
  let side = div("monitor-side", [fft_editor(io, v, set), fft_information(io)])
  @r.fragment([
    io.capture,
    frame_return(io),
    io.metrics,
    div("monitor", [main, side]),
  ])
}
