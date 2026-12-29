///|
pub(all) struct Calibration {
  a : @sar.Network
  patch : (@r.Props) -> Unit
  output : @sar.Evaluation?
  problem : String
  using_files : Bool
  training : Bool
  validation : Bool
  training_input : @r.Node
  validation_input : @r.Node
  example : (Bool) -> Unit
  publish : (Bool) -> Unit
  verify : () -> Unit
  save : (@sar.Coefficients) -> Unit
  load : (@r.File, (@sar.Coefficients) -> Unit, (String) -> Unit) -> Unit
}

///|
priv struct MetricPair {
  label : String
  before : Double
  after : Double
}

///|
fn compare_fit(r : @sar.Evaluation) -> FixedArray[MetricPair] {
  let a = r.original
  let b = r.fitted
  [
    { label: "SNDR (dB)", before: r.before.sndr, after: r.after.sndr, },
    { label: "ENOB (bit)", before: r.before.enob, after: r.after.enob, },
    { label: "SFDR (dBc)", before: r.before.sfdr, after: r.after.sfdr, },
    { label: "模型 DNL (LSB)", before: a.dPeak, after: b.dPeak, },
    { label: "模型 INL (LSB)", before: a.iPeak, after: b.iPeak, },
    {
      label: "模型失码",
      before: a.missing.to_double(),
      after: b.missing.to_double(),
    },
    {
      label: "模型回退",
      before: a.reversals.to_double(),
      after: b.reversals.to_double(),
    },
  ]
}

///|
fn calibration_deltas(report : FixedArray[MetricPair]) -> @r.Node {
  let columns = headers(["指标", "校准前", "校准后", "后 − 前"])
  let rows = FixedArray::makei(report.length(), fn(i) {
    let row = report[i]
    let change = row.after - row.before
    let style = if !change.is_finite() || change == 0.0 {
      ""
    } else if (change > 0.0) == (i < 3) {
      "sar-good"
    } else {
      "sar-bad"
    }
    let prefix = if change.is_finite() && change > 0.0 { "+" } else { "" }
    h("tr", attrs().set("key", row.label), [
      cell_text(row.label),
      cell_text(compact(row.before, digits=4)),
      cell_text(compact(row.after, digits=4)),
      h("td", cls(style), [txt(prefix + compact(change, digits=4))]),
    ])
  })
  div("scroll-table numeric", [table_body(columns, rows)])
}

///|
fn fit_graph(a : @sar.Network, r : @sar.Evaluation, view : String) -> @r.Node {
  if view == "spectrum" {
    let n = r.before.spectrum.length() - 1
    let df = r.before.df
    let curves : FixedArray[Series] = [
      line_data(
        "校准前",
        FixedArray::makei(n, fn(i) { r.before.spectrum[i + 1] }),
      ),
      line_data(
        "校准后",
        FixedArray::makei(n, fn(i) { r.after.spectrum[i + 1] }),
      ),
    ]
    return graph(
      curves,
      "频率 (MHz)",
      "dBFS",
      x0=df / 1.0e6,
      x1=n.to_double() * df / 1.0e6,
      min=-145,
      max=0,
    )
  }
  if view == "weights" {
    let change = FixedArray::makei(a.n, fn(i) {
      r.coef.weights[i] - a.c.weights[i]
    })
    return graph(
      [line_data("校准 − 标称", change)],
      "判决序号",
      "LSB",
      integerTicks=true,
      x0=1,
      x1=a.n.to_double(),
      bars=true,
    )
  }
  let inl = view == "inl"
  if inl && (r.original.reversals > 0 || r.fitted.reversals > 0) {
    return div("hint warning", [
      txt("存在码序回退，无法对比单值转换点 INL。"),
    ])
  }
  graph(
    [
      line_data("校准前", if inl { r.original.inl } else { r.original.dnl }),
      line_data("校准后", if inl { r.fitted.inl } else { r.fitted.dnl }),
    ],
    "输出码",
    "LSB",
  )
}

///|
fn fit_warnings(io : Calibration, r : @sar.Evaluation) -> @r.Node {
  let a = r.original
  let b = r.fitted
  let static_issue = if b.missing > a.missing || b.reversals > a.reversals {
    let gaps = a.missing.to_string() + " → " + b.missing.to_string()
    let reversed = a.reversals.to_string() + " → " + b.reversals.to_string()
    div("hint warning", [
      txt(
        "重构后模型失码 " +
        gaps +
        "，回退 " +
        reversed +
        "。当前拟合以均方误差为目标，请同时检查静态指标。",
      ),
    ])
  } else {
    @r.empty()
  }
  let provenance = if io.using_files {
    let note = if !io.validation {
      "尚未提供验证判决。FFT 是将当前系数应用于模拟阵列的结果。"
    } else if !io.training && io.a.c.fit != "manual" {
      "训练数据来自模拟阵列，请核对验证数据的位序与实际位权。"
    } else {
      "请确认验证码流来自独立的单音输入。"
    }
    div("hint warning", [
      txt(note + " DNL / INL 和失码始终由当前行为模型计算。"),
    ])
  } else {
    @r.empty()
  }
  let reason = if r.after.reason != "" {
    r.after.reason
  } else {
    r.before.reason
  }
  @r.fragment([
    static_issue,
    provenance,
    if reason == "" {
      @r.empty()
    } else {
      div("hint warning", [txt(reason)])
    },
  ])
}

///|
fn corrected_csv(a : @sar.Network, r : @sar.Evaluation) -> Unit {
  let m = (1 << a.c.bits).to_double()
  fn code(v : Double) -> Double {
    ((v + 1.0) * m / 2.0 + 0.5).floor()
  }
  csv_file(
    "SAR_corrected.csv",
    FixedArray::makei(r.corrected.length() + 1, fn(i) {
      if i == 0 {
        return [Text("index"), Text("before"), Text("after")]
      }
      [
        Numeric((i - 1).to_double()),
        Numeric(code(r.raw[i - 1])),
        Numeric(code(r.corrected[i - 1])),
      ]
    }),
  )
}

///|
fn fit_results(
  io : Calibration,
  r : @sar.Evaluation,
  view : String,
  choose : (String) -> Unit,
) -> @r.Node {
  let summary = stats([
    reading("校准前 SNDR", quantity(r.before.sndr), unit="dB"),
    reading("校准后 SNDR", quantity(r.after.sndr), unit="dB"),
    reading(
      "ENOB 变化",
      quantity(r.after.enob - r.before.enob, digits=3),
      unit="bit",
    ),
    reading("拟合 RMS", quantity(r.rms, digits=4), unit="LSB"),
  ])
  let report = compare_fit(r)
  let download = csv_action("指标 CSV", "SAR_metrics.csv", fn() {
    FixedArray::makei(report.length() + 1, fn(i) {
      if i == 0 {
        return [Text("metric"), Text("before"), Text("after")]
      }
      let item = report[i - 1]
      [Text(item.label), Numeric(item.before), Numeric(item.after)]
    })
  })
  let label = if view != "spectrum" {
    "行为模型"
  } else if io.validation {
    "外部判决"
  } else {
    "模拟验证"
  }
  let select = segments(
    [
      ("spectrum", "FFT"),
      ("dnl", "DNL"),
      ("inl", "INL"),
      ("weights", "位权修正"),
    ],
    view,
    choose,
  )
  let bar = div("inline-actions", [
    select,
    h("span", cls("lab-tag"), [txt(label)]),
  ])
  let help = "验证 · " +
    r.validation_name +
    " · " +
    ticks_text(r.raw.length()) +
    " 点 · " +
    r.window +
    " · " +
    decimal(io.a.c.fs) +
    " MS/s。输出按目标位宽四舍五入并限幅。训练误差按舍入前的重构值计算。"
  let actions = div("lab-actions", [
    toolbar_action("button sm", "", "查看原始频谱", fn() {
      (io.publish)(false)
    }),
    send_to("查看校准频谱", fn() { (io.publish)(true) }, primary=true),
    toolbar_action("plain", "", "重构码流 CSV", fn() {
      corrected_csv(io.a, r)
    }),
  ])
  let panel = panel_view(
    "校准前后对比",
    [
      bar,
      fit_graph(io.a, r, view),
      note(help),
      fit_warnings(io, r),
      calibration_deltas(report),
      actions,
    ],
    mark="Activity",
    action=download,
  )
  @r.fragment([summary, panel])
}

///|
fn set_manual(io : Calibration, coef : @sar.Coefficients) -> Unit {
  (io.patch)(attrs().set("fit", "manual").set("correction", coef))
}

///|
fn fitted_weights(io : Calibration, r : @sar.Evaluation) -> @r.Node {
  let a = io.a
  let c = a.c
  let coef = r.coef
  let columns = headers([
    "拍", "标称", "模型实际", "重构权重", "权重修正",
  ])
  let rows = FixedArray::makei(a.n, fn(i) {
    let w = coef.weights[i]
    h("tr", attrs().set("key", i), [
      cell_text(branch_name(i)),
      labeled_cell("标称", compact(c.weights[i], digits=5)),
      labeled_cell("模型实际", compact(a.actual[i], digits=5)),
      labeled_cell("重构权重", compact(w, digits=6)),
      labeled_cell("权重修正", compact(w - c.weights[i], digits=6)),
    ])
  })
  let rms = "训练 RMS " +
    compact(r.raw_rms, digits=4) +
    " → " +
    compact(r.rms, digits=4) +
    " LSB "
  let details = div("code-read", [
    plain("b", "截距 " + compact(coef.bias, digits=5) + " LSB"),
    txt(rms),
    plain("span", ticks_text(r.training_count) + " 条判决"),
  ])
  fn export_weights() -> Unit {
    csv_file(
      "SAR_fit.csv",
      FixedArray::makei(a.n + 1, fn(i) {
        if i == 0 {
          return [
            Text("cycle"),
            Text("target"),
            Text("model"),
            Text("weight"),
            Text("intercept"),
          ]
        }
        let k = i - 1
        [
          Numeric(i.to_double()),
          Numeric(c.weights[k]),
          Numeric(a.actual[k]),
          Numeric(coef.weights[k]),
          Numeric(coef.bias),
        ]
      }),
    )
  }
  let buttons = div("lab-actions", [
    toolbar_action("button sm", "", "转入手动微调", fn() {
      set_manual(io, coef)
    }),
    send_to("转为手动并验证闭环", fn() {
      set_manual(io, coef)
      (io.verify)()
    }),
    toolbar_action("plain", "", "导出位权 CSV", export_weights),
  ])
  let save = toolbar_action("plain", "FileDown", "导出系数", fn() {
    (io.save)(coef)
  })
  panel_view(
    "校准系数",
    [
      details,
      div("scroll-table readings pairs", [table_body(columns, rows)]),
      buttons,
    ],
    mark="SlidersHorizontal",
    action=save,
  )
}

///|
fn calibration_inputs(io : Calibration) -> @r.Node {
  let n = io.a.n.to_string()
  let help = "一次转换占一行，训练表包含 VIN（0 至 Vref，单位 V）和 D1 至 D" +
    n +
    "（按判决顺序的 0 / 1）。验证表使用独立的等间隔正弦记录，只需判决列。请将采样率设为实际值。"
  panel_view(
    "前台标定与独立验证",
    [
      note(help),
      div("inline-actions", [
        io.training_input,
        toolbar_action("plain", "", "下载训练示例", fn() {
          (io.example)(false)
        }),
      ]),
      div("inline-actions", [
        io.validation_input,
        toolbar_action("plain", "", "下载验证示例", fn() {
          (io.example)(true)
        }),
      ]),
      note(
        "每个文件支持 64–65,536 行。不能从最终 DOUT 唯一还原内部判决。训练使用中心码目标 VIN / Vref × 2^N − 0.5，验证数据不参与拟合。",
      ),
    ],
    mark="FileCheck2",
    extra="lab-controls",
  )
}

///|
fn manual_controls(io : Calibration) -> @r.Node {
  let c = io.a.c
  let original = c.correction
  let bias = setting(
    "截距",
    original.bias,
    fn(bias) { set_manual(io, { ..original, bias, }) },
    unit="LSB",
    min=-1.0e6,
    max=1.0e6,
  )
  let entries = FixedArray::makei(original.weights.length(), fn(i) {
    let name = branch_name(i)
    let control = number_input(
      name + " 重构权重",
      original.weights[i],
      fn(value) {
        set_manual(io, {
          ..original,
          weights: adjust(original.weights, i, value),
        })
      },
      min=-1.0e6,
      max=1.0e6,
    )
    input_group(name, control)
  })
  let restore = toolbar_action("plain", "", "恢复标称位权", fn() {
    set_manual(io, { weights: c.weights.copy(), bias: 0, })
  })
  @r.fragment([bias, @r.fragment(entries), restore])
}

///|
fn calibration_options(io : Calibration) -> @r.Node {
  let c = io.a.c
  let file = @r.element_ref()
  let (msg, warn) = @r.use_state("")
  let select = dropdown(
    "校准方法",
    [
      ("ls", "最小二乘 · 全位权"),
      ("lms", "归一化 LMS"),
      ("gain", "仅偏移与增益"),
      ("manual", "手动位权"),
    ],
    c.fit,
    fn(fit) { (io.patch)(attrs().set("fit", fit)) },
  )
  let info = match c.fit {
    "ls" =>
      "对完整判决矩阵做 QR 分解，同时拟合截距和各位权重。"
    "lms" => "二值判决转为 ±1 特征，逐样本更新截距和位权。"
    "gain" => "用标称数字码拟合统一增益和偏移。"
    _ => "按判决位加权求和，最后加截距。"
  }
  let lms = if c.fit == "lms" {
    @r.fragment([
      setting(
        "LMS 步长",
        c.rate,
        fn(v) { (io.patch)(attrs().set("rate", v)) },
        min=0.0001,
        max=1.9,
      ),
      setting(
        "训练轮数",
        c.epochs.to_double(),
        fn(v) { (io.patch)(attrs().set("epochs", v.to_int())) },
        min=1,
        max=100,
        step="1",
      ),
    ])
  } else {
    @r.empty()
  }
  fn read(e : @r.Event) -> Unit {
    guard e.file() is Some(f) else { return }
    if f.size > 65536.0 {
      warn("系数文件过大。")
      return
    }
    (io.load)(
      f,
      fn(coefficients) {
        set_manual(io, coefficients)
        warn("")
      },
      warn,
    )
  }
  let upload = attrs()
    .set("type", "file")
    .set("accept", ".json")
    .set("hidden", true)
    .set("ref", file)
    .set("aria-label", "选择系数文件")
    .set("onChange", read)
  let error = if msg == "" {
    @r.empty()
  } else {
    h("div", cls("error-text").set("role", "alert"), [txt(msg)])
  }
  panel_view(
    "数字重构",
    [
      select,
      lms,
      note(info + " 请同时观察静态失码和动态性能。"),
      h("input", upload, []),
      toolbar_action("button sm", "Upload", "载入校准系数", fn() {
        file.current.click()
      }),
      error,
      if c.fit == "manual" {
        manual_controls(io)
      } else {
        @r.empty()
      },
    ],
    mark="SlidersHorizontal",
    extra="lab-controls",
  )
}

///|
#export_name("calibrationPage")
pub fn calibration_page(io : Calibration) -> @r.Node {
  let (view, choose) = @r.use_state("spectrum")
  let content = match io.output {
    Some(result) =>
      @r.fragment([
        fit_results(io, result, view, choose),
        fitted_weights(io, result),
      ])
    None =>
      h("div", cls("hint warning").set("role", "alert"), [txt(io.problem)])
  }
  div("tool-layout", [
    div("tool-main", [content, calibration_inputs(io)]),
    div("tool-controls", [calibration_options(io)]),
  ])
}
