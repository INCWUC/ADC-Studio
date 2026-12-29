///|
pub(all) struct Alignment {
  clk : Int32
  vp : Int32
  vn : Int32
  bit : Int32
  fall : Bool
  level : Double
  delay : Double
  skip : Int32
}

///|
pub(all) struct AlignmentResult {
  error : String
  measured : FixedArray[@wave.Aligned]
}

///|
fn alignment_defaults() -> Alignment {
  {
    clk: -1,
    vp: -1,
    vn: -1,
    bit: -1,
    fall: false,
    level: 0.5,
    skip: 0,
    delay: 0,
  }
}

///|
fn alignment_channels(
  cols : FixedArray[OptionItem],
  config : Alignment,
) -> Alignment {
  if config.clk >= 0 || config.vp >= 0 || config.vn >= 0 {
    return config
  }
  fn find(list : Array[String]) -> Int32 {
    for c in cols {
      let name = c.label.to_lower()
      if list.iter().any(fn(s) { name.contains(s[:]) }) {
        return numeric_value(c.value).to_int()
      }
    }
    -1
  }
  {
    ..config,
    clk: find(["clk", "clock"]),
    vp: find(["vp", "topp", "dacp"]),
    vn: find(["vn", "topn", "dacn"]),
    bit: find(["dec", "cmp", "comp"]),
  }
}

///|
fn alignment_inputs(
  s : Alignment,
  cols : FixedArray[OptionItem],
  change : (Alignment) -> Unit,
) -> @r.Node {
  fn channel(
    label : String,
    value : Int32,
    optional : Bool,
    pick : (Int32) -> Unit,
  ) -> @r.Node {
    let options : FixedArray[OptionItem] = FixedArray::makei(
      cols.length() + 1,
      fn(i) {
        if i == 0 {
          {
            value: "-1",
            label: if optional {
              "不比较"
            } else {
              "选择通道"
            },
          }
        } else {
          cols[i - 1]
        }
      },
    )
    input_group(label, optional_select(label, value, options, pick))
  }
  div("sar-fields", [
    channel("判决时钟", s.clk, false, fn(clk) { change({ ..s, clk, }) }),
    channel("正顶板", s.vp, false, fn(vp) { change({ ..s, vp, }) }),
    channel("负顶板", s.vn, false, fn(vn) { change({ ..s, vn, }) }),
    channel("判决输出", s.bit, true, fn(bit) { change({ ..s, bit, }) }),
    setting(
      "时钟及判决阈值",
      s.level,
      fn(level) { change({ ..s, level, }) },
      min=-50,
      max=50,
      unit="V",
    ),
    setting(
      "取样延时",
      s.delay,
      fn(delay) { change({ ..s, delay, }) },
      min=-1.0e8,
      max=1.0e8,
      unit="ns",
    ),
    setting(
      "跳过边沿",
      s.skip.to_double(),
      fn(v) { change({ ..s, skip: v.to_int(), }) },
      min=0,
      max=1.0e7,
      step="1",
    ),
    dropdown(
      "触发方向",
      [("0", "上升沿"), ("1", "下降沿")],
      if s.fall {
        "1"
      } else {
        "0"
      },
      fn(k) { change({ ..s, fall: k == "1", }) },
    ),
  ])
}

///|
fn aligned_table(
  model : FixedArray[@sar.SwitchStep],
  measured : FixedArray[@wave.Aligned],
) -> FixedArray[FixedArray[@report.Cell]] {
  FixedArray::makei(model.length() + 1, fn(i) {
    if i == 0 {
      return [
        Text("cycle"),
        Text("time_s"),
        Text("model_p_V"),
        Text("model_n_V"),
        Text("measured_p_V"),
        Text("measured_n_V"),
        Text("delta_diff_V"),
        Text("decision"),
        Text("measured_decision"),
      ]
    }
    let a = model[i - 1]
    let r = measured[i - 1]
    [
      Numeric(i.to_double()),
      Numeric(r.time),
      Numeric(a.vp),
      Numeric(a.vn),
      Numeric(r.vp),
      Numeric(r.vn),
      Numeric(r.vp - r.vn - a.diff),
      Numeric(a.decision.to_double()),
      if r.decision < 0 {
        Empty
      } else {
        Numeric(r.decision.to_double())
      },
    ]
  })
}

///|
fn alignment_report(
  model : FixedArray[@sar.SwitchStep],
  s : Alignment,
  data : AlignmentResult,
) -> @r.Node {
  if data.error != "" {
    return h("div", cls("error-text").set("role", "alert"), [txt(data.error)])
  }
  let measured = data.measured
  let n = model.length()
  if measured.length() != n {
    return @r.empty()
  }
  let mut error = 0.0
  let mut bad = 0
  for i in 0..<n {
    let r = measured[i]
    error = Double::max(error, (r.vp - r.vn - model[i].diff).abs())
    if r.decision != model[i].decision {
      bad += 1
    }
  }
  let message = if s.bit >= 0 {
    plain("b", "判决不一致 " + bad.to_string() + " 拍")
  } else {
    @r.empty()
  }
  let report = div("code-read", [
    txt("差分最大偏差 " + compact(error * 1000.0, digits=5) + " mV "),
    message,
  ])
  let graph = graph(
    [
      line_data("模型", FixedArray::makei(n, fn(i) { model[i].diff })),
      line_data(
        "波形",
        FixedArray::makei(n, fn(i) { measured[i].vp - measured[i].vn }),
      ),
    ],
    "判决拍次",
    "Vp − Vn (V)",
    integerTicks=true,
    x0=1,
    x1=n.to_double(),
    points=true,
  )
  let export_table = csv_action("导出对齐结果", "SAR_alignment.csv", fn() {
    aligned_table(model, measured)
  })
  @r.fragment([report, graph, export_table])
}

///|
#export_name("alignment")
pub fn alignment(
  model : FixedArray[@sar.SwitchStep],
  cols : FixedArray[OptionItem],
  loaded : Bool,
  picker : (() -> Unit) -> @r.Node,
  read : (Alignment) -> AlignmentResult,
) -> @r.Node {
  let (config, change) = tool("sar-align-options", alignment_defaults())
  let s = alignment_channels(cols, config)
  let select = picker(fn() { change(alignment_defaults()) })
  let example = toolbar_action("plain", "Download", "下载对齐示例", fn() {
    let text = @sar.alignment_example(model, decimal)
    @r.save_text("SAR_scope.csv", text, "text/csv;charset=utf-8")
  })
  let result = if loaded {
    @r.fragment([
      alignment_inputs(s, cols, change),
      alignment_report(model, s, read(s)),
    ])
  } else {
    @r.empty()
  }
  let help = "导入 ViVA CSV / VCSV、Spectre CSV 或 MAT。按每拍的比较时钟取样，选择与模型输入、策略及电压标尺匹配的一次转换。示例从当前模型生成。"
  panel_view(
    "Cadence 逐拍对齐",
    [div("inline-actions", [select, example]), note(help), result],
    mark="GitCompareArrows",
    extra="lab-controls",
  )
}
