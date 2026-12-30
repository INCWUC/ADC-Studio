///|
pub(all) struct EditDesign {
  spectrum : @bench.DesignPoint
  current : @bench.DesignPoint?
  replacing : String
  append : Bool
  close : () -> Unit
  save : (@bench.DesignPoint, Bool) -> Unit
  remove : () -> Unit
}

///|
priv struct BoxInput {
  unit : Int32
  text : String
}

///|
priv struct DesignForm {
  point : @bench.DesignPoint
  name : String
  fs : BoxInput
  bw : BoxInput
  power : BoxInput
  sndr : String
}

///|
fn printable(n : Double) -> String {
  if n.is_finite() {
    decimal(@format.significant(n, 13))
  } else {
    ""
  }
}

///|
fn box_input(key : String, n : Double) -> BoxInput {
  let unit = @bench.si_unit(key, n)
  { unit, text: printable(n / @bench.si_scale(key, unit)), }
}

///|
fn begin_edit(d : @bench.DesignPoint) -> DesignForm {
  let sndr = if d.source == "manual" {
    printable(d.sndr)
  } else if d.sndr.is_finite() {
    quantity(d.sndr, digits=4)
  } else {
    ""
  }
  {
    name: d.name,
    point: d,
    fs: box_input("fs", d.fs),
    bw: box_input("bw", d.bw),
    power: box_input("power", d.reading("power")),
    sndr,
  }
}

///|
fn design_measure(
  key : String,
  form : DesignForm,
  set : (DesignForm) -> Unit,
) -> @r.Node {
  let (title, units, field) = match key {
    "fs" => ("设计采样率", ["S/s", "kS/s", "MS/s", "GS/s"], form.fs)
    "bw" => ("设计带宽", ["Hz", "kHz", "MHz", "GHz"], form.bw)
    _ => ("设计功耗", ["nW", "µW", "mW", "W"], form.power)
  }
  let power = key == "power"
  fn update(point : @bench.DesignPoint, field : BoxInput) -> Unit {
    match key {
      "fs" => set({ ..form, fs: field, point, })
      "bw" => set({ ..form, bw: field, point, })
      _ => set({ ..form, power: field, point, })
    }
  }
  fn edit(e : @r.Event) -> Unit {
    let text = e.value()
    let next = form.point.edit(key, text, field.unit, fn(n) {
      @format.significant(n, 15)
    })
    update(next, { ..field, text, })
  }
  let input = attrs()
    .set("aria-label", title)
    .set("inputMode", "decimal")
    .set("value", field.text)
    .set("placeholder", if power { "未知可留空" } else { "输入数值" })
    .set("onChange", edit)
  let choices : FixedArray[OptionItem] = FixedArray::makei(units.length(), fn(
    i,
  ) {
    { value: i.to_string(), label: units[i], }
  })
  let select = optional_select(title + "单位", field.unit, choices, fn(unit) {
    let n = form.point.reading(key)
    let text = if n.is_finite() {
      printable(n / @bench.si_scale(key, unit))
    } else {
      field.text
    }
    update(form.point, { unit, text, })
  })
  input_group(
    title + (if power { "（可选）" } else { "" }),
    div("design-value", [h("input", input, []), select]),
  )
}

///|
fn design_source(
  io : EditDesign,
  form : DesignForm,
  set : (DesignForm) -> Unit,
  issue : String,
) -> @r.Node {
  let point = form.point
  let hint = if point.source == "manual" {
    "填写同一设计工作点的指标。"
  } else if point.fin.is_finite() {
    "已应用的分析结果 · 输入 " + frequency(point.fin)
  } else {
    "已应用的分析结果"
  }
  let title = if issue != "" {
    issue
  } else {
    "重新读取采样率、带宽和 SNDR，清空功耗"
  }
  let props = cls("button sm")
    .set("type", "button")
    .set("disabled", issue != "")
    .set("title", title)
    .set("onClick", fn() {
      let name = if form.name == "" { io.spectrum.name } else { form.name }
      set(begin_edit({ ..io.spectrum, name, }))
    })
  let source = div("design-source", [
    wrap("div", [
      plain("strong", @bench.design_name(point.source) + review_suffix(point)),
      plain("span", hint),
    ]),
    h("button", props, [glyph("RefreshCw"), txt("读取当前 FFT")]),
  ])
  let warning = if issue != "" {
    h("p", cls("small-note"), [
      txt("当前 FFT 无法读取。" + issue + " 可手动填写。"),
    ])
  } else {
    @r.empty()
  }
  let replace = if io.replacing != "" {
    let what = if io.append {
      "可保留原设计并新增一个点，或只替换当前基准。"
    } else {
      "已达 6 个设计点，可替换基准或回到地图移除一个点。"
    }
    h("p", cls("small-note design-replace"), [
      txt("当前基准为「" + io.replacing + "」。" + what),
    ])
  } else {
    @r.empty()
  }
  @r.fragment([source, warning, replace])
}

///|
fn design_metrics(point : @bench.DesignPoint) -> @r.Node {
  fn value(title : String, v : String) -> @r.Node {
    wrap("div", [plain("span", title), plain("b", v)])
  }
  div("design-fom", [
    value("OSR", quantity(point.fs / (2.0 * point.bw))),
    value("Walden", @format.reading(point.reading("walden"), "walden")),
    value("Schreier", @format.reading(point.reading("schreier"), "schreier")),
  ])
}

///|
#export_name("designEditor")
pub fn design_editor(io : EditDesign) -> @r.Node {
  let source = io.spectrum
  let issue = source.issue()
  let (form, set) = @r.use_initial(fn() {
    let original = io.current.unwrap_or(
      if issue != "" {
        source.manual()
      } else {
        source
      },
    )
    begin_edit(original)
  })
  let point = { ..form.point, name: form.name.trim().to_owned(), }
  let error = point.issue()
  let invalid = error != ""
  let name = cls("text-field")
    .set("aria-label", "设计名称")
    .set("maxLength", 32)
    .set("value", form.name)
    .set("onChange", fn(e : @r.Event) { set({ ..form, name: e.value(), }) })
  let sndr = attrs()
    .set("aria-label", "设计 SNDR")
    .set("inputMode", "decimal")
    .set("value", form.sndr)
    .set("onChange", fn(e : @r.Event) {
      let text = e.value()
      let next = form.point.edit("sndr", text, 0, fn(v) { v })
      set({ ..form, sndr: text, point: next, })
    })
  let level = input_group(
    "设计 SNDR",
    h("label", cls("numberbox"), [h("input", sndr, []), plain("span", "dB")]),
  )
  let fields = div("design-grid", [
    design_measure("fs", form, set),
    design_measure("bw", form, set),
    level,
    design_measure("power", form, set),
  ])
  let remove = if io.current is Some(_) {
    let p = cls("plain remove-design")
      .set("type", "button")
      .set("onClick", io.remove)
    h("button", p, [glyph("Trash2"), txt("移除设计点")])
  } else {
    @r.empty()
  }
  let replace = if io.append {
    let p = cls("button")
      .set("type", "button")
      .set("disabled", invalid)
      .set("onClick", fn() { (io.save)(point, false) })
    h("button", p, [txt("替换并查看")])
  } else {
    @r.empty()
  }
  let label = if io.append {
    "保留并新增"
  } else if io.replacing != "" {
    "替换并查看"
  } else if io.current is Some(_) {
    "更新设计点"
  } else {
    "添加到地图"
  }
  let footer = div("dialog-foot", [
    remove,
    h("button", cls("button").set("type", "button").set("onClick", io.close), [
      txt("取消"),
    ]),
    replace,
    h(
      "button",
      cls("button primary").set("type", "submit").set("disabled", invalid),
      [txt(label)],
    ),
  ])
  let props = cls("design-editor").set("onSubmit", fn(e : @r.Event) {
    e.prevent_default()
    if !invalid {
      (io.save)(point, io.append)
    }
  })
  h("form", props, [
    design_source(io, form, set, issue),
    input_group("设计名称", h("input", name, [])),
    fields,
    if invalid {
      error_text(error)
    } else {
      design_metrics(point)
    },
    h("p", cls("small-note"), [
      txt(
        "可直接改写 FFT 数值，修改后标为手动输入。功耗请填同一工况的总功耗，留空时只在 SNDR 图中标出设计点。",
      ),
    ]),
    footer,
  ])
}

///|
#export_name("benchmarkShortcut")
pub fn benchmark_shortcut(
  dirty : Bool,
  dialog : (() -> Unit) -> @r.Node,
) -> @r.Node {
  let (open, set) = @r.use_state(false)
  let caption = if dirty {
    "请先应用 FFT 设置"
  } else {
    "将已应用的 FFT 结果标到性能地图"
  }
  let p = cls("plain check-frames benchmark-jump")
    .set("disabled", dirty)
    .set("title", caption)
    .set("aria-haspopup", "dialog")
    .set("onClick", fn() { set(true) })
  @r.fragment([
    h("button", p, [glyph("Crosshair"), txt("设计对标")]),
    if open {
      dialog(fn() { set(false) })
    } else {
      @r.empty()
    },
  ])
}

///|
pub(all) struct SummaryCard {
  point : @bench.DesignPoint
  axis : String
  reference : Int32
  count : Int32
  median : Double
  label : String
  view : String
  factor : Double
  factors : FixedArray[Double]
  edit : () -> Unit
  update : (String, Double) -> Unit
}

///|
#export_name("designSummary")
pub fn design_summary(v : SummaryCard) -> @r.Node {
  let d = v.point
  let mine = d.reading(v.axis)
  let prefix = if v.reference >= 0 {
    "基准 " + @bench.design_letter(v.reference) + " · "
  } else {
    ""
  }
  let source = @bench.design_name(d.source) +
    review_suffix(d) +
    " · " +
    @format.rate(d.fs) +
    " · " +
    frequency(d.bw)
  let title = div("design-name", [
    h("strong", attrs().set("title", d.name), [
      h("i", attrs().set("aria-hidden", "true"), []),
      txt(prefix + d.name),
    ]),
    plain("span", source),
  ])
  fn stat(key : String, caption : String, content : @r.Node) -> @r.Node {
    h("div", cls("design-stat").set("data-bench", key), [
      plain("span", caption),
      content,
    ])
  }
  let value = if mine.is_finite() {
    plain("b", @format.reading(mine, v.axis))
  } else {
    toolbar_action("plain", "", "补填功耗", v.edit)
  }
  let delta = if v.axis == "power" || v.axis == "walden" {
    "设计 / 中位数"
  } else {
    "设计 − 中位数"
  }
  let control = segments(
    [("all", "总览"), ("near", "相近"), ("zoom", "放大")],
    v.view,
    fn(s) { (v.update)(s, v.factor) },
    small=true,
  )
  let factors : FixedArray[OptionItem] = FixedArray::makei(v.factors.length(), fn(
    i,
  ) {
    let value = decimal(v.factors[i])
    { value, label: value + " 倍内", }
  })
  let range = choice(
    factors,
    decimal(v.factor),
    "相近工况范围",
    fn(s) { (v.update)(v.view, numeric_value(s)) },
    false,
  )
  div("design-summary", [
    title,
    stat("mine", "设计 " + v.label, value),
    stat(
      "median",
      "中位数 · " + v.count.to_string() + " 条",
      plain("b", @format.reading(v.median, v.axis)),
    ),
    stat("delta", delta, plain("b", @format.difference(mine, v.median, v.axis))),
    div("peer-controls", [control, range]),
  ])
}
