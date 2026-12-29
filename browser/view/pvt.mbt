///|
/// Keep project rows in their original browser representation. The
/// normalized conditions are derived only when the batch has changed.
pub(all) struct RawCondition {
  name : String
  index : Int32
  process : String
  result : @bench.Metrics?
}

///|
pub(all) struct BatchPlan {
  params : Applied
  capture : Take
}

///|
pub(all) struct Batch {
  files : FixedArray[@r.File]
  rows : FixedArray[RawCondition]
  example : Bool
  plan : BatchPlan?
}

///|
pub(all) struct PVTTrace {
  label : String
  name : String
  sndr : Double
}

///|
pub(all) struct OverlayInput {
  batch : Batch
  selected : FixedArray[Int32]
  publish : (FixedArray[PVTTrace]) -> Unit
  read : (@r.File, BatchPlan, String, (PVTTrace) -> Unit, (String) -> Unit) -> () -> Unit
  draw : (FixedArray[PVTTrace]) -> String
  colors : FixedArray[String]
}

///|
extern "js" fn compare_names(a : String, b : String) -> Int32 =
  #| (a,b)=>a.localeCompare(b)

///|
pub(all) struct PVTInput {
  a : Measurement
  active : String
  has_template : Bool
  defaults : Applied
  windows : FixedArray[OptionItem]
  pending : FixedArray[@r.File]?
  consumed : () -> Unit
  example : () -> FixedArray[@r.File]
  normalize : (FixedArray[RawCondition]) -> FixedArray[@bench.Condition]
  start : (
    FixedArray[@r.File],
    Applied,
    Bool,
    Bool,
    (RawCondition, BatchPlan?) -> Unit,
    () -> Unit,
  ) -> Unit
  stop : () -> Unit
  stop_single : () -> Unit
  busy : Bool
  reading : Bool
  error : String
  read : (@r.File, BatchPlan, Bool) -> Unit
  open : () -> Unit
  download : (Batch, @bench.Limits, Bool) -> Unit
  overlay : (Batch, FixedArray[Int32]) -> @r.Node
  to_map : (Batch, FixedArray[Int32]) -> Unit
  benchmark : @r.Node
}

///|
/// Read selected traces one at a time. The cache is keyed by the source
/// batch as well as the index to avoid showing a replaced file's spectrum.
#export_name("conditionOverlay")
pub fn condition_overlay(io : OverlayInput) -> @r.Node {
  let initial : FixedArray[PVTTrace] = []
  let (lines, set) = @r.use_state(initial)
  let (error, warn) = @r.use_state("")
  let batch = io.batch
  let selected = io.selected
  let cache : Map[Int32, PVTTrace] = @r.memo_all(
    [@r.dep(batch.files), @r.dep(batch.plan)],
    fn() { Map([]) },
  )
  @r.effect_on([@r.dep(selected), @r.dep(batch.files), @r.dep(batch.plan)], fn() {
    warn("")
    set([])
    for i in cache.keys().to_array() {
      if !selected.iter().any(fn(k) { k == i }) {
        cache.remove(i)
      }
    }
    guard batch.plan is Some(plan) else { return fn() { () } }
    let mut stop = fn() { () }
    let mut alive = true
    fn next(i : Int32) -> Unit {
      if !alive {
        return
      }
      if i == selected.length() {
        set(
          FixedArray::makei(selected.length(), fn(j) {
            cache.get(selected[j]).unwrap()
          }),
        )
        return
      }
      let k = selected[i]
      if k < 0 || k >= batch.rows.length() || k >= batch.files.length() {
        warn("工况数据已变更，请重新选择。")
        return
      }
      if cache.contains(k) {
        next(i + 1)
        return
      }
      let row = batch.rows[k]
      let name = (if row.process == "" { "Run" } else { row.process }) +
        "-" +
        (row.index + 1).to_string()
      stop = (io.read)(
        batch.files[k],
        plan,
        name,
        fn(t) {
          if alive {
            cache[k] = t
            next(i + 1)
          }
        },
        warn,
      )
    }
    next(0)
    fn() {
      alive = false
      stop()
    }
  })
  let figure = @r.memo(lines, fn() {
    if lines.length() == 0 {
      ""
    } else {
      (io.draw)(lines)
    }
  })
  let enabled = lines.length() > 0 && lines.length() == selected.length()
  let props = cls("button sm")
    .set("disabled", !enabled)
    .set("onClick", fn() { (io.publish)(lines) })
  let button = h("button", props, [
    txt("送入论文绘图"),
    glyph("ArrowRight"),
  ])
  let contents = if error != "" {
    h("div", cls("error-text").set("role", "alert"), [txt(error)])
  } else if selected.length() == 0 {
    note("在表格中勾选最多 6 个工况进行比较。")
  } else if figure == "" {
    wrap("progress", [])
  } else {
    let labels = FixedArray::makei(lines.length(), fn(i) {
      let line = lines[i]
      let p = cls("pvt-legend").set("key", i).set("title", line.name)
      let swatch = h(
        "i",
        attrs().set("style", attrs().set("background", io.colors[i])),
        [],
      )
      h("span", p, [
        swatch,
        txt(line.label + " · " + quantity(line.sndr) + " dB"),
      ])
    })
    let graphic = cls("pvt-figure").set(
      "dangerouslySetInnerHTML",
      attrs().set("__html", figure),
    )
    @r.fragment([h("div", graphic, []), div("lab-actions", labels)])
  }
  panel_view(
    "工况频谱叠加",
    [contents],
    mark="Layers",
    extra="pvt-overlay",
    action=button,
  )
}

///|
fn metric_unit(k : String) -> String {
  match k {
    "sndr" => "dB"
    "sfdr" => "dBc"
    _ => "bit"
  }
}

///|
fn pvt_distribution(
  stats : @bench.Overview,
  metric : String,
  threshold : Double,
) -> @r.Node {
  guard @bench.histogram(stats.values) is Some(histogram) else {
    return @r.empty()
  }
  let bars = FixedArray::makei(histogram.buckets.length(), fn(i) {
    let b = histogram.buckets[i]
    let title = quantity(b.low, digits=3) +
      " – " +
      quantity(b.high, digits=3) +
      " · " +
      b.count.to_string() +
      " 个工况"
    let height = decimal(
        100.0 * b.count.to_double() / histogram.maximum.to_double(),
      ) +
      "%"
    let color = if b.high < threshold {
      "var(--trace-orange)"
    } else if b.low < threshold {
      "var(--quiet)"
    } else {
      "var(--trace-blue)"
    }
    let style = attrs().set("height", height).set("background", color)
    h("div", attrs().set("key", i).set("title", title), [
      h("div", attrs().set("style", style), [plain("span", b.count.to_string())]),
    ])
  })
  panel_view(
    metric.to_upper() + " 分布",
    [
      div("pvt-hist", bars),
      div("lab-between", [
        plain("span", quantity(histogram.low)),
        plain("span", metric_unit(metric)),
        plain("span", quantity(histogram.high)),
      ]),
      note(
        "等宽分组 · " +
        histogram.count.to_string() +
        " 个有效值。橙色低于下限，灰蓝色跨越下限。可用于检查 Monte Carlo 样本分布。",
      ),
    ],
    mark="ChartNoAxesCombined",
    extra="hist-panel",
  )
}

///|
fn pvt_summary(
  items : FixedArray[@bench.Condition],
  summary : @bench.Overview,
  metric : String,
) -> @r.Node {
  let stat = summary.stats
  let name = if stat.index >= 0 && stat.index < items.length() {
    items[stat.index].name
  } else {
    ""
  }
  let min_name = attrs()
  if name != "" {
    ignore(min_name.set("title", name))
  }
  let unit = metric_unit(metric)
  let label = metric.to_upper() + " · " + unit
  let decision = summary.passed.to_string() + " / " + items.length().to_string()
  let failures = "失败 " +
    summary.failed.to_string() +
    " · 需复核 " +
    summary.review.to_string()
  div("lab-summary", [
    wrap("div", [
      plain("small", "达标 / 已处理"),
      plain("strong", decision),
      plain("small", failures),
    ]),
    wrap("div", [
      plain("small", "最低 " + label),
      plain("strong", quantity(stat.min)),
      h("small", min_name, [txt(if name == "" { "无有效值" } else { name })]),
    ]),
    wrap("div", [
      plain("small", "平均 " + label),
      plain("strong", quantity(stat.average)),
      plain("small", "有效 " + stat.count.to_string() + " 组"),
    ]),
    wrap("div", [
      plain("small", "样本标准差 · " + unit),
      plain("strong", quantity(stat.sigma, digits=3)),
      plain("small", "分母 n − 1"),
    ]),
  ])
}

///|
priv struct BatchResults {
  batch : Batch
  items : FixedArray[@bench.Condition]
  limits : @bench.Limits
  selected : FixedArray[Int32]
  stats : @bench.Overview
  kpi : String
  filter : String
  order : String
  choose : (FixedArray[Int32]) -> Unit
  pick : (String) -> Unit
  show : (String) -> Unit
  sort : (String) -> Unit
}

///|
fn threshold_cell(
  r : @bench.Condition,
  key : String,
  limits : @bench.Limits,
) -> @r.Node {
  let v = r.metric(key)
  let class_name = if v < limits.threshold(key) { "below" } else { "" }
  h("td", cls(class_name).set("data-label", key.to_upper()), [txt(quantity(v))])
}

///|
fn batch_row(io : PVTInput, v : BatchResults, pos : Int32) -> @r.Node {
  let row = v.items[pos]
  let i = row.index
  let worst = pos == v.stats.stats.index
  let selected = v.selected.iter().any(fn(index) { index == i })
  let failed = row.result is None
  let disabled = failed || io.busy || (!selected && v.selected.length() >= 6)
  let checkbox = attrs()
    .set("type", "checkbox")
    .set("aria-label", "叠加 " + row.name)
    .set("checked", selected)
    .set("disabled", disabled)
    .set("onChange", fn() { (v.choose)(@bench.toggle_case(v.selected, i)) })
  let load = cls("plain filename")
    .set("title", row.name)
    .set("disabled", failed || io.reading)
    .set("onClick", fn() {
      if v.batch.plan is Some(plan) {
        (io.read)(v.batch.files[i], plan, v.batch.example)
      }
    })
  let status = row.grade(v.limits)
  let tag = cls(
    if status == "达标" {
      "lab-tag pass"
    } else {
      "lab-tag fail"
    },
  )
  let msg = if row.problem != "" {
    row.problem
  } else if row.result is Some(result) {
    result.notes
  } else {
    ""
  }
  let diagnostic = cls("lab-wrap").set("data-empty", msg == "")
  h("tr", cls(if worst { "worst" } else { "" }).set("key", i), [
    wrap("td", [h("input", checkbox, [])]),
    wrap("td", [
      h("button", load, [txt(row.name)]),
      if worst {
        h("span", cls("worst-mark"), [txt("最低")])
      } else {
        @r.empty()
      },
    ]),
    labeled_cell("工艺", if row.process == "" { "—" } else { row.process }),
    labeled_cell(
      "VDD (V)",
      if row.vdd.is_finite() {
        decimal(row.vdd)
      } else {
        "—"
      },
    ),
    labeled_cell(
      "温度 (°C)",
      if row.temp.is_finite() {
        decimal(row.temp)
      } else {
        "—"
      },
    ),
    labeled_cell("MC", if row.run == "" { "—" } else { row.run }),
    threshold_cell(row, "sndr", v.limits),
    threshold_cell(row, "sfdr", v.limits),
    threshold_cell(row, "enob", v.limits),
    threshold_cell(row, "snr", v.limits),
    threshold_cell(row, "thd", v.limits),
    wrap("td", [h("span", tag, [txt(status)])]),
    h("td", diagnostic, [txt(if msg == "" { "—" } else { msg })]),
  ])
}

///|
fn selector(
  label : String,
  items : FixedArray[(String, String)],
  value : String,
  change : (String) -> Unit,
) -> @r.Node {
  let options : FixedArray[OptionItem] = FixedArray::makei(items.length(), fn(
    i,
  ) {
    { value: items[i].0, label: items[i].1, }
  })
  choice(options, value, label, change, false)
}

///|
fn batch_results(io : PVTInput, v : BatchResults) -> @r.Node {
  let actions = div("lab-actions", [
    toolbar_action("plain", "Download", "CSV", fn() {
      (io.download)(v.batch, v.limits, false)
    }),
    toolbar_action("button sm", "FileSpreadsheet", "导出 Excel", fn() {
      (io.download)(v.batch, v.limits, true)
    }),
  ])
  let selected = v.selected
  let cannot_send = io.busy ||
    v.batch.plan is None ||
    selected.length() == 0 ||
    selected
    .iter()
    .any(fn(i) {
      i < 0 ||
      i >= v.items.length() ||
      v.items[i].problem != "" ||
      !v.items[i].metric("sndr").is_finite()
    })
  let send = cls("button sm primary pvt-to-map")
    .set("aria-haspopup", "dialog")
    .set("disabled", cannot_send)
    .set("onClick", fn() { if !cannot_send { (io.to_map)(v.batch, selected) } })
  let clear = "清空叠加 (" + selected.length().to_string() + "/6)"
  let filters = div("lab-filter", [
    selector(
      "统计指标",
      [("sndr", "SNDR"), ("sfdr", "SFDR"), ("enob", "ENOB")],
      v.kpi,
      v.pick,
    ),
    selector(
      "结果筛选",
      [
        ("all", "全部工况"),
        ("out", "异常与未达标"),
        ("pass", "仅达标"),
        ("errors", "读取失败"),
      ],
      v.filter,
      v.show,
    ),
    selector(
      "结果排序",
      [
        ("file", "文件顺序"),
        ("low", "指标从低到高"),
        ("name", "文件名排序"),
      ],
      v.order,
      v.sort,
    ),
    toolbar_action("plain", "", clear, fn() { (v.choose)([]) }),
    h("button", send, [glyph("ChartScatter"), txt("送入性能地图")]),
  ])
  let plan = match v.batch.plan {
    None => @r.empty()
    Some(run) => {
      let p = run.params
      let summary = run.capture.signal +
        " · " +
        frequency(p.fs, digits=7) +
        " · " +
        ticks_text(p.n) +
        " × " +
        p.frames.unwrap_or(1).to_string() +
        " · " +
        p.win +
        " · OSR " +
        compact(p.osr)
      note(
        "已运行 · " +
        summary +
        "。修改取样或 FFT 后请重新运行。门限实时生效，导出包含全部已处理行。",
      )
    }
  }
  let columns = headers([
    "叠加", "文件 / 工况", "工艺", "VDD (V)", "温度 (°C)", "MC", "SNDR",
    "SFDR", "ENOB", "SNR", "THD", "判定", "诊断 / 失败原因",
  ])
  let rows = FixedArray::makei(v.stats.positions.length(), fn(i) {
    batch_row(io, v, v.stats.positions[i])
  })
  let no_results = if rows.length() == 0 {
    h("p", cls("lab-empty"), [txt("没有符合筛选条件的工况。")])
  } else {
    @r.empty()
  }
  panel_view(
    "工况结果",
    [
      filters,
      plan,
      div("scroll-table", [table_body(columns, rows)]),
      no_results,
    ],
    extra="lab-table batch-table",
    action=actions,
  )
}

///|
extern "js" fn changed_parameters(p : Applied, fields : @r.Props) -> Applied =
  #| (p,fields)=>({...p,...fields})

///|
fn pvt_defaults() -> @bench.Limits {
  { sndr: 65, sfdr: 75, enob: 10.5, }
}

///|
fn batch_config(
  io : PVTInput,
  mode : String,
  switch_mode : (String) -> Unit,
  p : Applied,
  params : (Applied) -> Unit,
  automatic : Bool,
  auto : (Bool) -> Unit,
  limits : @bench.Limits,
  limit : (@bench.Limits) -> Unit,
) -> @r.Node {
  let entry = h("button", cls("plain").set("onClick", io.open), [
    txt("导入基准波形"),
    glyph("ArrowRight"),
  ])
  let source = dropdown(
    "取样模板",
    [("auto", "首个有效文件"), ("template", "当前频谱设置")],
    mode,
    switch_mode,
  )
  let specific = if mode == "auto" {
    let lengths : FixedArray[OptionItem] = FixedArray::makei(16, fn(i) {
      if i == 0 {
        return { value: "0", label: "自动统一", }
      }
      let v = (1 << (i + 5)).to_string()
      { value: v, label: v, }
    })
    let size = optional_select(
      "批量 FFT 点数",
      if automatic {
        0
      } else {
        p.n
      },
      lengths,
      fn(n) {
        auto(n == 0)
        if n != 0 {
          params(changed_parameters(p, attrs().set("n", n)))
        }
      },
    )
    let window = choice(
      io.windows,
      p.win,
      "批量窗函数",
      fn(win) { params(changed_parameters(p, attrs().set("win", win))) },
      false,
    )
    let ratios : FixedArray[OptionItem] = FixedArray::makei(10, fn(i) {
      let v = (1 << i).to_string()
      { label: v, value: v, }
    })
    let osr = optional_select("批量 OSR", p.osr.to_int(), ratios, fn(osr) {
      params(
        changed_parameters(
          p,
          attrs()
          .set("osr", osr)
          .set("search", if osr > 1 { "band" } else { "all" }),
        ),
      )
    })
    @r.fragment([
      input_group("FFT 点数", size),
      input_group("窗函数", window),
      input_group("过采样率", osr),
      setting(
        "无时间轴采样率",
        p.fs / 1.0e6,
        fn(v) { params(changed_parameters(p, attrs().set("fs", v * 1.0e6))) },
        unit="MHz",
        min=1.0e-9,
        max=1.0e8,
      ),
    ])
  } else {
    let a = io.a
    let label = if io.has_template {
      io.active +
      " · " +
      frequency(a.p.fs) +
      " · " +
      a.p.n.to_string() +
      " × " +
      a.frames.to_string() +
      " · " +
      a.p.win +
      " · OSR " +
      compact(a.p.osr)
    } else {
      "请先导入一份基准波形，配置取样与频谱。"
    }
    div("template-detail", [txt(label)])
  }
  let thresholds = div("lab-fields limits", [
    setting(
      "SNDR 下限",
      limits.sndr,
      fn(sndr) { limit({ ..limits, sndr, }) },
      unit="dB",
    ),
    setting(
      "SFDR 下限",
      limits.sfdr,
      fn(sfdr) { limit({ ..limits, sfdr, }) },
      unit="dBc",
    ),
    setting(
      "ENOB 下限",
      limits.enob,
      fn(enob) { limit({ ..limits, enob, }) },
      unit="bit",
    ),
    toolbar_action("plain", "", "恢复示例门限", fn() {
      limit(pvt_defaults())
    }),
  ])
  panel_view(
    "统一取样与 FFT",
    [
      div("lab-fields", [source, specific]),
      note(
        "运行时固定信号名、位序、取样和 FFT 设置。缺列、样本不足或采样率差异超过 1 ppm 的文件单独报错。自定义点数、延时和分段平均可复用当前频谱。",
      ),
      thresholds,
    ],
    mark="SlidersHorizontal",
    extra="batch-config",
    action=entry,
  )
}

///|
fn batch_header(
  io : PVTInput,
  batch : Batch,
  mode : String,
  ref_input : @r.Ref[@r.Element],
  example : () -> Unit,
  start : () -> Unit,
  stage : (FixedArray[@r.File]) -> Unit,
) -> @r.Node {
  let n = batch.files.length()
  let processed = batch.rows.length()
  let progress = processed.to_string() + "/" + n.to_string()
  let state = if io.busy {
    "处理中 " + progress
  } else if processed == 0 {
    "待分析"
  } else if processed == n {
    "分析完成"
  } else {
    "已停止 " + progress
  }
  let title = (if batch.example { "合成示例 · " } else { "" }) +
    n.to_string() +
    " 个文件 · " +
    state
  let files = batch.files.iter().map(fn(file) { file.name }).join("\n")
  let caption = if n == 0 {
    ""
  } else {
    batch.files[0].name +
    (if n > 1 { " 等 · 可拖入多份 CSV / VCSV / MAT" } else { "" })
  }
  let source = div("lab-source", [
    h("span", cls("lab-icon"), [glyph("FileSpreadsheet")]),
    wrap("div", [
      plain("strong", title),
      h("small", attrs().set("title", files), [txt(caption)]),
    ]),
  ])
  let input = attrs()
    .set("ref", ref_input)
    .set("type", "file")
    .set("aria-label", "选择工况文件")
    .set("multiple", true)
    .set("hidden", true)
    .set("accept", ".csv,.vcsv,.tsv,.txt,.dat,.out,.mat,.prn")
    .set("onChange", fn(e : @r.Event) { stage(e.files()) })
  let button = if io.busy {
    toolbar_action("button sm", "", "停止分析", io.stop)
  } else {
    let disabled = n == 0 || (mode == "template" && !io.has_template)
    let props = cls("button primary sm")
      .set("disabled", disabled)
      .set("onClick", start)
    h("button", props, [glyph("Play"), txt("开始批量分析")])
  }
  let actions = div("lab-actions", [
    h("input", input, []),
    toolbar_action("plain", "FlaskConical", "加载示例", example),
    toolbar_action("button sm", "FileUp", "选择多个文件", fn() {
      ref_input.current.click()
    }),
    button,
  ])
  h("section", cls("card lab-bar batch-load"), [source, actions])
}

///|
#export_name("pvtPage")
pub fn pvt_page(io : PVTInput) -> @r.Node {
  let initial : Batch = { files: [], example: true, rows: [], plan: None, }
  let (batch, update) = tool("pvt-data", initial)
  let (limits, limit) = tool("pvt-limits", pvt_defaults())
  let empty : FixedArray[Int32] = []
  let (selected, choose) = tool("pvt-traces", empty)
  let (mode, switch_mode) = tool("pvt-mode", "auto")
  let (p, params) = tool("pvt-params", io.defaults)
  let (automatic, auto) = tool("pvt-auto", true)
  let (kpi, pick) = @r.use_state("sndr")
  let (filter, show) = @r.use_state("all")
  let (order, sort) = @r.use_state("file")
  let original = @r.use_ref(io.a)
  let input = @r.element_ref()
  let rows = @r.memo(batch.rows, fn() { (io.normalize)(batch.rows) })
  let stats = @r.memo_all(
    [@r.dep(rows), @r.dep(limits), @r.dep(kpi), @r.dep(filter), @r.dep(order)],
    fn() {
      @bench.summarize_pvt(rows, limits, kpi, filter, order, compare_names)
    },
  )
  fn prepare(files : FixedArray[@r.File], example : Bool) -> Unit {
    (io.stop_single)()
    choose([])
    show("all")
    update({ files, example, rows: [], plan: None, })
  }
  fn stage(files : FixedArray[@r.File]) -> Unit {
    if files.length() == 0 {
      return
    }
    (io.stop)()
    prepare(files, false)
  }
  fn begin(
    files : FixedArray[@r.File],
    example : Bool,
    settings : Applied,
    automatic : Bool,
    template : Bool,
  ) -> Unit {
    if files.length() == 0 {
      return
    }
    prepare(files, example)
    let first : Array[Int32] = []
    let completed : Array[RawCondition] = []
    fn append(row : RawCondition, plan : BatchPlan?) -> Unit {
      if row.result is Some(_) && first.length() < 3 {
        first.push(row.index)
      }
      completed.push(row)
      update({
        files,
        example,
        rows: FixedArray::from_array(completed[:]),
        plan,
      })
    }
    (io.start)(files, settings, automatic, template, append, fn() {
      choose(FixedArray::from_array(first[:]))
    })
  }
  fn demo() -> Unit {
    switch_mode("auto")
    params(io.defaults)
    auto(true)
    begin((io.example)(), true, io.defaults, true, false)
  }
  fn start() -> Unit {
    begin(
      batch.files,
      batch.example,
      p,
      automatic,
      mode == "template" && io.has_template,
    )
  }
  @r.active(true, fn() {
    if io.pending is None && batch.example && batch.rows.length() == 0 {
      demo()
    }
    fn() { () }
  })
  @r.effect_on([@r.dep(io.a)], fn() {
    if !@r.same(io.a, original.current) && io.has_template {
      (io.stop)()
      switch_mode("template")
    }
    original.current = io.a
    fn() { () }
  })
  @r.effect_on([@r.dep(io.pending)], fn() {
    if io.pending is Some(files) {
      stage(files)
      (io.consumed)()
    }
    fn() { () }
  })
  let head = batch_header(io, batch, mode, input, demo, start, stage)
  let progress = if io.busy {
    h(
      "progress",
      attrs().set("max", batch.files.length()).set("value", batch.rows.length()),
      [],
    )
  } else {
    @r.empty()
  }
  let error = if io.error == "" {
    @r.empty()
  } else {
    h("div", cls("error-text").set("role", "alert"), [txt(io.error)])
  }
  let config = batch_config(
    io, mode, switch_mode, p, params, automatic, auto, limits, limit,
  )
  let results = if rows.length() > 0 {
    let detail : BatchResults = {
      batch,
      items: rows,
      limits,
      selected,
      stats,
      kpi,
      filter,
      order,
      choose,
      pick,
      show,
      sort,
    }
    @r.fragment([
      pvt_summary(rows, stats, kpi),
      batch_results(io, detail),
      div("batch-viz", [
        (io.overlay)(batch, selected),
        pvt_distribution(stats, kpi, limits.threshold(kpi)),
      ]),
    ])
  } else {
    @r.empty()
  }
  let footer = note(
    "文件名示例 TT_1.8V_27C_MC03.csv。未识别的工况字段留空。默认门限为示例值，请按设计目标设置。统计包含所有可计算的该项指标。点击文件名可在频谱页复核。",
  )
  div("lab", [head, progress, error, config, results, io.benchmark, footer])
}
