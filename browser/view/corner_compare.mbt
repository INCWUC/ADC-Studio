///|
fn design_name(source : String) -> String {
  match source {
    "demo" => "示例 FFT"
    "fft" => "FFT 快照"
    "pvt" => "PVT 快照"
    "pvtDemo" => "PVT 示例"
    _ => "手动输入"
  }
}

///|
fn design_letter(i : Int32) -> String {
  if i >= 0 && i < 6 {
    "ABCDEF"[i:i + 1].to_owned()
  } else {
    ""
  }
}

///|
fn review_suffix(d : @bench.DesignPoint) -> String {
  if d.review == 1 {
    " · 需复核"
  } else {
    ""
  }
}

///|
fn error_text(issue : String) -> @r.Node {
  if issue == "" {
    @r.empty()
  } else {
    h("div", cls("design-error").set("role", "alert"), [txt(issue)])
  }
}

///|
#export_name("pvtDesigns")
pub fn pvt_designs(
  points : FixedArray[@bench.DesignPoint],
  existing : Int32,
  send : (FixedArray[@bench.DesignPoint], Int32, Bool) -> Unit,
  close : () -> Unit,
) -> @r.Node {
  let (mode, choose) = @r.use_state("append")
  let (base, focus) = @r.use_state(0)
  let (power, edit) = @r.use_state(FixedArray::make(points.length(), ""))
  if points.length() == 0 {
    return @r.empty()
  }
  let replace = mode == "replace"
  let count = (if replace { 0 } else { existing }) + points.length()
  let group = FixedArray::makei(points.length(), fn(i) {
    points[i].apply_milliwatts(power[i])
  })
  let mut issue = if count > 6 {
    "追加后超过 6 个设计点，请减少勾选数量或选择「替换整组」。"
  } else {
    ""
  }
  for i in 0..<group.length() {
    let problem = group[i].issue()
    if problem != "" && issue == "" {
      issue = "工况 " + (i + 1).to_string() + " · " + problem
      break
    }
  }
  let info = div("corner-info", [
    plain("b", "已选 " + points.length().to_string() + " 个工况"),
    plain(
      "span",
      @format.rate(points[0].fs) + " · 带宽 " + frequency(points[0].bw),
    ),
  ])
  let existing_count = existing.to_string()
  let mode_picker = if existing == 0 {
    @r.empty()
  } else {
    let options = segments(
      [("append", "追加"), ("replace", "替换整组")],
      mode,
      choose,
      small=true,
    )
    let alert = if replace {
      h("p", cls("corner-alert"), [
        txt(
          "确认后将移除原有 " +
          existing_count +
          " 个设计点。请先保存需要保留的工程。",
        ),
      ])
    } else {
      @r.empty()
    }
    @r.fragment([
      div("corner-mode", [
        plain("span", "地图已有 " + existing_count + " 个设计点"),
        options,
      ]),
      alert,
    ])
  }
  let title = div("corner-head", [
    plain("span", "基准与工况"),
    plain("span", "SNDR"),
    plain("span", "功耗 (mW)"),
  ])
  let entries = FixedArray::makei(points.length(), fn(i) {
    let d = group[i]
    let k = (i + 1).to_string()
    let radio = attrs()
      .set("type", "radio")
      .set("name", "reference")
      .set("aria-label", "基准工况 " + k + " " + d.name)
      .set("checked", base == i)
      .set("onChange", fn() { focus(i) })
    let mark = if d.review == 1 { plain("em", "需复核") } else { @r.empty() }
    let input = cls("text-field")
      .set("aria-label", "工况 " + k + " 功耗")
      .set("aria-invalid", d.issue() != "")
      .set("placeholder", "可留空")
      .set("inputMode", "decimal")
      .set("value", power[i])
      .set("onChange", fn(e : @r.Event) {
        let copy = power.copy()
        copy[i] = e.value()
        edit(copy)
      })
    let style = if base == i { "corner-row chosen" } else { "corner-row" }
    h("div", cls(style).set("key", i), [
      wrap("label", [h("input", radio, []), wrap("span", [txt(d.name), mark])]),
      plain("b", quantity(d.sndr) + " dB"),
      h("input", input, []),
    ])
  })
  let submit = cls("button primary")
    .set("disabled", issue != "")
    .set("onClick", fn() { if issue == "" { send(group, base, replace) } })
  let footer = div("dialog-foot", [
    toolbar_action("button", "", "取消", close),
    h("button", submit, [
      txt(if replace { "确认替换整组" } else { "添加到地图" }),
    ]),
  ])
  div("corner-compare", [
    info,
    mode_picker,
    div("corner-rows", [title, @r.fragment(entries)]),
    error_text(issue),
    h("p", cls("small-note"), [
      txt(
        "选中一行作为基准。带入本次运行的指标和工况标签，功耗由你填写。地图仍使用原有的文献筛选条件。",
      ),
    ]),
    footer,
  ])
}
