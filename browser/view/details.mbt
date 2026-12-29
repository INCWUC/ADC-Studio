///|
pub(all) struct MetricLabel {
  id : String
  label : String
  unit : String
  help : String
}

///|
fn metric_value(a : Measurement, key : String) -> Double {
  match key {
    "enob" => a.enob
    "sndr" => a.sndr
    "snr" => a.snr
    "sfdr" => a.sfdr
    "thd" => a.thd
    _ => @double.not_a_number
  }
}

///|
fn metric_badge() -> @r.Node {
  let stroke = attrs().set("stroke", "currentColor").set("strokeWidth", "1.6")
  let stairs = attrs()
    .set("stroke", "currentColor")
    .set("strokeWidth", "1.6")
    .set("strokeLinejoin", "round")
  let p = cls("metric-emblem")
    .set("viewBox", "0 0 117 100")
    .set("fill", "none")
    .set("aria-hidden", "true")
  h("svg", p, [
    svg_path("M2 104C35 104 46 29 87 29S136 100 156 100", stroke),
    svg_path("M15 103h14V89h13V74h13V59h13V44h13V29h13v15h13v15h13v15", stairs),
  ])
}

///|
#export_name("metricCards")
pub fn metric_cards(
  a : Measurement,
  labels : FixedArray[MetricLabel],
) -> @r.Node {
  let icons = ["Gauge", "AudioLines", "Signal", "RadioTower", "Waves"]
  let cards = FixedArray::makei(labels.length(), fn(i) {
    let m = labels[i]
    let title = match m.help.split_once("，") {
      Some((first, _)) => first.to_owned()
      None => m.help
    }
    let head = wrap("div", [
      h("span", cls("micon"), [glyph(icons[i])]),
      plain("span", m.label),
      h("span", cls("metric-name"), [txt(title)]),
      hint_icon(m.help),
    ])
    let value = h("strong", attrs().set("data-metric", m.id), [
      txt(quantity(metric_value(a, m.id))),
      plain("small", m.unit),
    ])
    h("section", cls("card metric m-" + m.id).set("key", m.id), [
      head,
      if i == 0 {
        metric_badge()
      } else {
        @r.empty()
      },
      value,
    ])
  })
  div("metrics", cards)
}

///|
pub(all) struct TakeSettings {
  mode : String
  twos : Bool
  normalizedBy : Double
  offset : Double
  skip : Int32
  logic : Double
}

///|
pub(all) struct Take {
  signal : String
  channels : FixedArray[String]
  settings : TakeSettings
  axis : String
  rawCount : Int32
  count : Int32
  start : Double
  end : Double
  warnings : FixedArray[String]
}

///|
fn time_span(start : Double, end : Double) -> String {
  @format.time_label(start, 9) + " 至 " + @format.time_label(end, 9)
}

///|
#export_name("takeFields")
pub fn take_fields(
  c : Take,
  bits : Int32,
  mode : String,
  how : String,
  rate : Double,
  start : Double,
  end : Double,
) -> FixedArray[FixedArray[String]] {
  let s = c.settings
  let bus = s.mode == "bits"
  let format = if bits > 0 {
    let encoding = if s.mode == "signed" {
      "有符号整数"
    } else if s.twos {
      "二进制补码"
    } else {
      "偏移二进制"
    }
    bits.to_string() + " bit · " + encoding
  } else {
    "满量程峰值 " +
    @format.decimal(s.normalizedBy) +
    " · 中点 " +
    @format.decimal(s.offset)
  }
  let skip = if s.skip > 0 {
    " · 跳过 " + ticks_text(s.skip) + " 点"
  } else {
    ""
  }
  let threshold = if bus {
    " · 判决阈值 " + @format.decimal(s.logic) + " V"
  } else {
    ""
  }
  [
    [
      if bus {
        "信号顺序 MSB → LSB"
      } else {
        "原始信号"
      },
      c.channels.iter().join(" · "),
    ],
    ["时间轴", c.axis + " · 原始 " + ticks_text(c.rawCount) + " 点"],
    ["取样设置", how + skip],
    ["输出格式", mode + " · " + format + threshold],
    [
      "取样频率",
      frequency(rate, digits=7) + " · " + ticks_text(c.count) + " 点",
    ],
    ["已取样范围", time_span(c.start, c.end)],
    ["当前 FFT 区间", time_span(start, end)],
  ]
}

///|
#export_name("captureStrip")
pub fn capture_strip(
  c : Take,
  format : String,
  sampling : String,
  has_file : Bool,
  reimport : () -> Unit,
  describe : () -> FixedArray[FixedArray[String]],
) -> @r.Node {
  let (open, expand) = @r.use_state(false)
  let title = h(
    "button",
    cls("strip-title")
    .set("aria-expanded", open)
    .set("onClick", fn() { expand(!open) }),
    [
      glyph("FileSpreadsheet"),
      plain("strong", format),
      plain("span", c.signal),
      wrap("i", []),
      plain("span", sampling),
      glyph("ChevronDown"),
    ],
  )
  let load = cls("plain").set("onClick", reimport)
  if !has_file {
    ignore(
      load.set(
        "title", "当前工程只保留取样结果。可重新导入原始波形，或在工程中使用「替换波形」。",
      ),
    )
  }
  let again = h("button", load, [
    glyph("RefreshCw"),
    txt(if has_file { "重新取样" } else { "导入原始波形" }),
  ])
  let rows = if open {
    let fields = describe()
    let entries = FixedArray::makei(fields.length(), fn(i) {
      let entry = fields[i]
      h("div", attrs().set("key", entry[0]), [
        plain("span", entry[0]),
        plain("b", entry[1]),
      ])
    })
    let warnings = FixedArray::makei(c.warnings.length(), fn(i) {
      h("p", cls("capture-note").set("key", i), [
        glyph("Info"),
        txt(c.warnings[i]),
      ])
    })
    div("capture-rows", [@r.fragment(entries), @r.fragment(warnings)])
  } else {
    @r.empty()
  }
  div("capture-strip card", [wrap("div", [title, again]), rows])
}

///|
fn noise_readings(a : Measurement) -> @r.Node {
  let band = frequency((a.dcBins + 1).to_double() * a.df, digits=4) +
    " – " +
    frequency(a.last.to_double() * a.df, digits=4)
  let values = [
    ("带内积分噪声", quantity(a.noiseDb) + " dBFS"),
    (
      "噪声有效值",
      if a.noiseDb.is_finite() {
        compact(a.integratedRms * 1.0e6, digits=4) + " µFS"
      } else {
        "—"
      },
    ),
    ("平均噪声谱密度", quantity(a.density) + " dBFS/Hz"),
    ("等效噪声带宽", frequency(a.enbw * a.df, digits=5)),
    (
      "分段功率平均",
      ticks_text(a.frames) + " × " + ticks_text(a.p.n) + " 点",
    ),
    ("有效积分频段", band),
    ("基波电平", quantity(a.tones[0].db) + " dBFS"),
    (
      "最大杂散",
      if a.spurBin > 0 {
        frequency(a.spurBin.to_double() * a.df, digits=5)
      } else {
        "—"
      },
    ),
    (
      "噪声谱斜率",
      if a.slope.is_finite() {
        quantity(a.slope, digits=1) + " dB/dec"
      } else {
        "—"
      },
    ),
    ("谱线积分半宽", "± " + a.radius.to_string() + " bins"),
  ]
  let rows = FixedArray::makei(values.length(), fn(i) {
    let (name, v) = values[i]
    h("div", attrs().set("key", name), [
      plain("span", name),
      plain("strong", if a.reason != "" { "—" } else { v }),
    ])
  })
  div("noise-stats", [
    @r.fragment(rows),
    plain(
      "p", "带内积分噪声剔除直流保护区、基波和已识别的谐波。PSD 以满量程正弦功率为参考，使用实际频点宽度与窗能量校正。",
    ),
  ])
}

///|
fn goto_bin(label : String, txt_bin : String, callback : () -> Unit) -> @r.Node {
  let p = cls("plain jump-bin")
    .set("aria-label", label)
    .set("onClick", callback)
  h("button", p, [glyph("Crosshair"), txt(txt_bin)])
}

///|
fn spur_list(a : Measurement, focus : (Int32, String) -> Unit) -> @r.Node {
  if a.spurs.length() == 0 {
    return h(
      "p",
      cls("capture-note").set("style", attrs().set("padding", 20)),
      [txt("当前无法分辨有效杂散，请查看智能诊断。")],
    )
  }
  let rows = FixedArray::makei(a.spurs.length(), fn(i) {
    let spur = a.spurs[i]
    let n = (i + 1).to_string()
    let title = "#" + n
    let harmonic = if spur.order > 0 {
      "H" + spur.order.to_string()
    } else {
      "杂散"
    }
    let locate = goto_bin("定位杂散 " + n, " " + spur.bin.to_string(), fn() {
      focus(spur.bin, title)
    })
    h("tr", attrs().set("key", spur.bin), [
      wrap("td", [h("span", cls("harm-tag"), [txt(title)]), txt(harmonic)]),
      labeled_cell("频率", frequency(spur.freq, digits=5)),
      labeled_cell("幅度 dBFS", quantity(spur.db)),
      labeled_cell("相对 dBc", quantity(spur.dbc)),
      h("td", attrs().set("data-end", ""), [locate]),
    ])
  })
  let columns = headers([
    "排序", "频率", "幅度 (dBFS)", "相对基波 (dBc)", "定位",
  ])
  div("scroll-table readings bin-list", [table_body(columns, rows)])
}

///|
fn harmonics(a : Measurement, focus : (Int32, String) -> Unit) -> @r.Node {
  let columns = headers([
    "分量", "频率", "幅度 (dBFS)", "相对基波 (dBc)", "FFT Bin",
  ])
  let rows = FixedArray::makei(a.tones.length(), fn(i) {
    let t = a.tones[i]
    let first = t.order == 1
    let order = t.order.to_string()
    let badge = if first { "F1" } else { "H" + order }
    let tag = h(
      "span",
      cls(if first { "harm-tag fund" } else { "harm-tag " }),
      [txt(badge)],
    )
    let name = if first { "基波" } else { order + " 次谐波" }
    let status = @report.tone_status(t, false)
    let state = if status == "带内" { "" } else { " · " + status }
    let locate = if t.empty {
      txt("—")
    } else {
      let label = if first { "定位基波" } else { "定位谐波 " + order }
      goto_bin(label, t.bin.to_string(), fn() { focus(t.bin, badge) })
    }
    let resolved = @report.resolved(t)
    h("tr", attrs().set("key", t.order), [
      wrap("td", [tag, txt(name + state)]),
      labeled_cell(
        "频率",
        if t.empty {
          "—"
        } else {
          frequency(t.freq, digits=5)
        },
      ),
      labeled_cell("幅度 dBFS", if resolved { quantity(t.db) } else { "—" }),
      labeled_cell(
        "相对 dBc",
        if resolved && @report.resolved(a.tones[0]) {
          quantity(t.dbc)
        } else {
          "—"
        },
      ),
      h("td", attrs().set("data-end", ""), [locate]),
    ])
  })
  div("scroll-table readings bin-list", [table_body(columns, rows)])
}

///|
pub(all) struct Finding {
  title : String
  level : String
  evidence : String
  action : String
  bin : Int32?
}

///|
pub(all) struct DetailInput {
  a : Measurement
  file : String
  focus : (Int32, String) -> Unit
  warnings : FixedArray[String]
  findings : FixedArray[Finding]
  search : String
  window : String
}

///|
fn findings_csv(p : DetailInput) -> Unit {
  let rows : Array[FixedArray[@report.Cell]] = []
  rows.push([
    Text("级别"),
    Text("项目"),
    Text("依据"),
    Text("建议"),
    Text("Bin"),
  ])
  for warning in p.warnings {
    rows.push([
      Text("注意"),
      Text("FFT 检查"),
      Text(warning),
      Text(""),
      Text(""),
    ])
  }
  for d in p.findings {
    let label = if d.level == "info" { "参考" } else { "注意" }
    let bin = match d.bin {
      Some(i) => @report.Numeric(i.to_double())
      None => @report.Empty
    }
    rows.push([
      Text(label),
      Text(d.title),
      Text(d.evidence),
      Text(d.action),
      bin,
    ])
  }
  csv_file(p.file + "_diagnosis.csv", FixedArray::from_array(rows[:]))
}

///|
fn findings_panel(p : DetailInput, count : Int32) -> @r.Node {
  let a = p.a
  let download = toolbar_action("plain", "Download", "导出诊断", fn() {
    findings_csv(p)
  })
  let head = div("diag-head", [plain("strong", "FFT 智能诊断"), download])
  let warnings = FixedArray::makei(p.warnings.length(), fn(i) {
    h("p", cls("warn-line").set("key", i), [
      glyph("AlertTriangle"),
      txt(p.warnings[i]),
    ])
  })
  let list = FixedArray::makei(p.findings.length(), fn(i) {
    let d = p.findings[i]
    let jump = match d.bin {
      None => @r.empty()
      Some(bin) =>
        toolbar_action("plain", "Crosshair", " Bin " + bin.to_string(), fn() {
          (p.focus)(bin, d.title)
        })
    }
    h("div", cls("finding " + d.level).set("key", i), [
      glyph(if d.level == "info" { "Info" } else { "AlertTriangle" }),
      wrap("div", [
        plain("strong", d.title),
        plain("div", d.evidence),
        plain("small", d.action),
      ]),
      jump,
    ])
  })
  let healthy = if count == 0 {
    wrap("p", [
      glyph("CircleCheck"),
      txt("未检测到超量程、谐波重叠或基波越界。"),
    ])
  } else {
    @r.empty()
  }
  let bandwidth = "积分频点 " +
    (a.dcBins + 1).to_string() +
    " – " +
    a.last.to_string() +
    "，共 " +
    ticks_text(a.x.length()) +
    " 个样本，" +
    a.frames.to_string() +
    " 段线性功率平均，使用 " +
    p.window +
    " 窗。"
  let spur = if a.spurBin != 0 {
    "最大杂散位于 " + frequency(a.spurBin.to_double() * a.df) + "。"
  } else {
    "没有可分辨的带内杂散。"
  }
  let noise = "等效噪声带宽 " +
    quantity(a.enbw, digits=3) +
    " bins。平均带内噪声电平 " +
    quantity(a.floor) +
    " dBFS / bin。" +
    spur
  let slope = if a.reason == "" && a.slope.is_finite() {
    let text = "噪声谱斜率约 " +
      quantity(a.slope, digits=1) +
      " dB/dec，在 " +
      frequency(a.slopeLo) +
      " 至 " +
      frequency(a.slopeHi) +
      " 排除已识别谱线后，按对数频段的中位电平拟合。斜率不能单独用于判定噪声整形阶数。"
    wrap("p", [glyph("ChartNoAxesColumn"), txt(text)])
  } else {
    @r.empty()
  }
  let policy = "基波按「" +
    p.search +
    "」识别。相邻杂散、低信噪比、非相干输入和多音信号均可能造成误差。"
  div("diagnostics", [
    head,
    @r.fragment(warnings),
    @r.fragment(list),
    healthy,
    wrap("p", [glyph("Activity"), txt(bandwidth)]),
    wrap("p", [glyph("Radio"), txt(noise)]),
    slope,
    wrap("p", [glyph("CircleHelp"), txt(policy)]),
  ])
}

///|
#export_name("fftDetails")
pub fn fft_details(p : DetailInput) -> @r.Node {
  let (active, choose) = @r.use_state("tones")
  let a = p.a
  let count = p.warnings.length() +
    p.findings.iter().filter(fn(d) { d.level != "info" }).count()
  let topics = [
    ("tones", "谐波详情"),
    ("spurs", "杂散排行"),
    ("noise", "噪声分析"),
    ("diag", "智能诊断"),
  ]
  let buttons = FixedArray::makei(topics.length(), fn(i) {
    let (key, title) = topics[i]
    let props = cls(if active == key { "active" } else { "" })
      .set("key", key)
      .set("onClick", fn() { choose(key) })
    if key == "diag" {
      ignore(props.set("aria-label", title))
    }
    let n = if key == "diag" && count > 0 {
      plain("b", count.to_string())
    } else {
      @r.empty()
    }
    h("button", props, [txt(title), n])
  })
  let download = match active {
    "tones" =>
      csv_action("导出 CSV", p.file + "_harmonics.csv", fn() {
        @report.tone_rows(a.tones)
      })
    "spurs" =>
      csv_action("导出 CSV", p.file + "_spurs.csv", fn() {
        @report.spur_rows(a.spurs)
      })
    _ => @r.empty()
  }
  let content = match active {
    "tones" => harmonics(a, p.focus)
    "spurs" => spur_list(a, p.focus)
    "noise" => noise_readings(a)
    _ => findings_panel(p, count)
  }
  let props = cls("card details")
  if active == "diag" {
    ignore(props.set("data-manual-view", "diag"))
  } else if a.frames > 1 {
    ignore(props.set("data-manual-view", "frames"))
  }
  h("section", props, [
    div("detail-head", [div("detail-tabs", buttons), download]),
    content,
  ])
}
