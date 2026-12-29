///|
pub(all) struct Filtered {
  a : Measurement
  counts : FixedArray[Int32]
  first : Int32
  inBand : Bool
  response : @dsp.FirResponse
}

///|
pub(all) struct FilterIO {
  average : Measurement
  defaults : @dsp.FirPlan
  initial : Int32
  times : FixedArray[Double]
  error : String
  clear : () -> Unit
  select : (Int32) -> Measurement
  run : (@dsp.FirPlan, Measurement, Int32, Double, (Filtered) -> Unit) -> () -> Unit
  draw : (Measurement) -> @r.Node
  publish : (Measurement, Bool) -> Unit
  save : (Measurement) -> Unit
}

///|
priv struct FilterState {
  p : @dsp.FirPlan
  result : Filtered
  source : Measurement
}

///|
priv struct Hint {
  text : String
  help : Bool
}

///|
fn hint_component(t : Hint) -> @r.Node {
  tip(t.text, t.help)
}

///|
fn hint_icon(text : String, help~ : Bool = false) -> @r.Node {
  @r.render(hint_component, { text, help, })
}

///|
fn readout(label : String, value : String) -> @r.Node {
  wrap("span", [txt(label), plain("b", value)])
}

///|
fn filter_controls(
  io : FilterIO,
  config : @dsp.FirPlan,
  p : @dsp.FirPlan,
  a : Measurement,
  frame : Int32,
  select : (Int32) -> Unit,
  set : (@dsp.FirPlan) -> Unit,
) -> @r.Node {
  let fs = a.p.fs
  let rate = fs / p.factor.to_double()
  let bw = rate * p.pass / 2.0
  let delay = (p.taps - 1) / 2 * (p.factor - 1)
  let stages = @math.log2(p.factor.to_double()).to_int()
  let timing = "输入 " +
    ticks_text(a.p.n) +
    " 点 · " +
    frequency(fs) +
    "。" +
    stages.to_string() +
    " 级半带 FIR 各抽取 2 倍，总群延迟 " +
    ticks_text(delay) +
    " 个输入周期，约 " +
    compact(delay.to_double() / fs * 1.0e6, digits=5) +
    " µs。"
  let segments_list = io.average.segments
  let frame_picker = if frame >= 0 && frame < segments_list.length() {
    let options : FixedArray[OptionItem] = FixedArray::makei(
      segments_list.length(),
      fn(i) {
        let row = segments_list[i]
        let status = if row.reason != "" {
          "需复核"
        } else {
          quantity(row.sndr) + " dB"
        }
        let mark = if io.average.stability.worst is Some(v) && v == row.index {
          " · 最低"
        } else {
          ""
        }
        {
          value: row.index.to_string(),
          label: "第 " +
          (row.index + 1).to_string() +
          " 段 · " +
          status +
          mark,
        }
      },
    )
    let picker = choice(
      options,
      frame.to_string(),
      "抽取输入段",
      fn(s) { select(numeric_value(s).to_int()) },
      false,
    )
    form_field(
      "抽取输入段",
      hint_icon(
        "按所选段重新识别基波，抽取前后使用该段的样本。",
      ),
      picker,
    )
  } else {
    @r.empty()
  }
  let factors = FixedArray::makei(8, fn(i) {
    if i == 0 {
      ("0", "自动 · " + @dsp.factor_for(a.p.osr).to_string() + "×")
    } else {
      let s = (1 << i).to_string()
      (s, s + "×")
    }
  })
  let factor = dropdown("抽取倍率", factors, config.factor.to_string(), fn(
    s,
  ) {
    set({ ..config, factor: numeric_value(s).to_int(), })
  })
  let taps = dropdown(
    "每级抽头数",
    [("31", "31"), ("63", "63"), ("127", "127"), ("255", "255")],
    p.taps.to_string(),
    fn(s) { set({ ..config, taps: numeric_value(s).to_int(), }) },
  )
  let ratios : FixedArray[OptionItem] = FixedArray::makei(5, fn(i) {
    {
      value: "0." + (i + 5).to_string(),
      label: ((i + 5) * 10).to_string() + "%",
    }
  })
  let ratio = choice(
    ratios,
    @format.decimal(p.pass),
    "通带比例",
    fn(s) { set({ ..config, pass: numeric_value(s), }) },
    false,
  )
  let tip = hint_icon(
    "通带截止频率相对输出奈奎斯特频率的比例。缩小通带可增加抗混叠余量。",
  )
  let edges = segments(
    [("trim", "有效区间"), ("wrap", "周期延拓")],
    if p.cyclic {
      "wrap"
    } else {
      "trim"
    },
    fn(v) { set({ ..config, cyclic: v == "wrap", }) },
    small=true,
  )
  let description = if p.cyclic {
    "把同一段信号首尾拼接。仅建议用于已验证的相干周期记录，边界跳变会产生泄漏。"
  } else {
    "仅保留卷积核完整覆盖的输出，使用七项 Blackman-Harris 窗抑制截断泄漏。"
  }
  panel_view(
    "数字抽取",
    [
      note(timing),
      frame_picker,
      factor,
      taps,
      form_field("通带比例", tip, ratio),
      div("ns-target", [
        readout("输出速率", frequency(rate)),
        readout("积分带宽", frequency(bw)),
      ]),
      input_group("记录边界", edges),
      note(description),
      h("a", cls("plain").set("href", "#fft"), [
        txt("设置输入点数与采样率 "),
        glyph("ArrowRight"),
      ]),
    ],
    extra="lab-controls",
    reset=fn() {
      set(io.defaults)
      select(0)
    },
  )
}

///|
fn fir_response_panel(f : @dsp.FirResponse, fs : Double) -> @r.Node {
  let curve = graph(
    [line_data("半带 FIR", f.curve)],
    "频率 / 输出采样率",
    "幅度 (dB)",
    min=-180,
    max=5,
    x0=0,
    x1=1,
  )
  panel_view(
    "级联幅频响应",
    [
      curve,
      div("ns-readout", [
        readout("通带截止 ", frequency(fs * f.pass)),
        readout("阻带起点 ", frequency(fs * f.stop)),
        readout(
          "通带最大偏差 ",
          @format.decimal(@format.significant(f.ripple, 3)) + " dB",
        ),
        readout("阻带峰值 ", quantity(f.rejection, digits=1) + " dB"),
      ]),
      note(
        "图示 0 至输出采样率。通带从直流开始，阻带评估覆盖至输入奈奎斯特频率，数值取离散网格极值。",
      ),
    ],
    mark="Filter",
  )
}

///|
fn send_to(
  label : String,
  action : () -> Unit,
  primary~ : Bool = false,
) -> @r.Node {
  let props = cls(if primary { "button sm primary" } else { "button sm" }).set(
    "onClick", action,
  )
  h("button", props, [txt(label + " "), glyph("ArrowRight")])
}

///|
fn fir_chain(
  io : FilterIO,
  p : @dsp.FirPlan,
  a : Measurement,
  r : Filtered,
  bw : Double,
) -> @r.Node {
  let f = r.response
  let taps = csv_action("滤波系数", "FIR_coefficients.csv", fn() {
    FixedArray::makei(f.b.length() + 1, fn(i) {
      if i == 0 {
        [Text("tap"), Text("coefficient")]
      } else {
        [Numeric((i - 1).to_double()), Numeric(f.b[i - 1])]
      }
    })
  })
  let rows = FixedArray::makei(r.counts.length(), fn(i) {
    let input_rate = a.p.fs / (1 << i).to_double()
    h("tr", attrs().set("key", i), [
      cell_text((i + 1).to_string()),
      cell_text(frequency(input_rate)),
      cell_text(frequency(input_rate / 2.0)),
      cell_text(ticks_text(r.counts[i])),
      cell_text(p.taps.to_string()),
    ])
  })
  let table = table_body(
    headers(["级", "输入速率", "输出速率", "样本数", "抽头"]),
    rows,
  )
  let offset = (a.p.start + r.first).to_string()
  let text = "各级共用同一组系数。输出时标已补偿群延迟，首点对齐原始样本 " +
    offset +
    "。SNDR 均积分至 " +
    frequency(bw) +
    "，输入用 " +
    a.p.win +
    "，输出用 " +
    r.a.p.win +
    "。记录长度、窗和积分掩码的差异也会影响结果。"
  let warning = if f.rejection > -75.0 {
    div("hint warning", [
      txt(
        "阻带峰值为 " +
        quantity(f.rejection) +
        " dB，带外噪声可能折叠进通带。可增加抽头数或减小通带比例。",
      ),
    ])
  } else {
    @r.empty()
  }
  panel_view(
    "抽取链",
    [
      div("scroll-table numeric", [table]),
      note(text),
      warning,
      div("lab-actions", [
        toolbar_action("button sm", "Download", "抽取码流", fn() {
          (io.save)(r.a)
        }),
        send_to("查看输出时域", fn() { (io.publish)(r.a, true) }),
      ]),
    ],
    mark="Layers",
    action=taps,
  )
}

///|
fn fir_output(
  io : FilterIO,
  p : @dsp.FirPlan,
  a : Measurement,
  r : Filtered,
  which : String,
  show : (String) -> Unit,
  initial : Double,
) -> @r.Node {
  let rate = a.p.fs / p.factor.to_double()
  let v = r.a
  let summary = stats([
    reading("输出采样率", frequency(rate)),
    reading("有效样本", ticks_text(v.p.n)),
    reading(
      "抽取前 SNDR",
      if r.inBand && v.reason == "" {
        quantity(initial)
      } else {
        "—"
      },
      unit="dB",
    ),
    reading(
      "抽取后 SNDR",
      if r.inBand {
        quantity(v.sndr)
      } else {
        "—"
      },
      unit="dB",
    ),
  ])
  let why = if a.reason != "" {
    "输入段无法测量。" + a.reason + "。已隐藏 SNDR 比较。"
  } else if !r.inBand {
    "原基波位于通带外或低于输出分辨率。下图仅定位带内峰值，已隐藏 SNDR 比较。"
  } else {
    v.reason
  }
  let warning = if why == "" {
    @r.empty()
  } else {
    div("hint warning", [glyph("AlertTriangle"), txt(why)])
  }
  let bar = div("card studio-actions", [
    segments(
      [
        ("output", "输出频谱"),
        ("response", "滤波响应"),
        ("input", "输入频谱"),
      ],
      which,
      show,
      small=true,
    ),
    send_to("分析抽取结果", fn() { (io.publish)(v, false) }, primary=true),
  ])
  let graph = if which == "response" {
    fir_response_panel(r.response, a.p.fs)
  } else {
    (io.draw)(if which == "input" { a } else { v })
  }
  @r.fragment([
    summary,
    warning,
    bar,
    graph,
    fir_chain(io, p, a, r, rate * p.pass / 2.0),
  ])
}

///|
/// The active output is a pair of immutable inputs: segment identity and
/// resolved FIR plan. Cancel the previous worker if either input changes.
#export_name("filterPage")
pub fn filter_page(io : FilterIO) -> @r.Node {
  let (frame, select) = @r.use_state(io.initial)
  let (config, set) = tool("fir-plan", io.defaults)
  let (which, show) = @r.use_state("output")
  let blank : FilterState? = None
  let (out, keep) = @r.use_state(blank)
  let selected = if frame >= 0 && frame < io.average.segments.length() {
    frame
  } else {
    -1
  }
  let a = @r.memo_all([@r.dep(io.average), @r.dep(selected)], fn() {
    if selected < 0 {
      io.average
    } else {
      (io.select)(selected)
    }
  })
  let p = @r.memo_all([@r.dep(config), @r.dep(a.p.osr)], fn() {
    if config.factor == 0 {
      { ..config, factor: @dsp.factor_for(a.p.osr), }
    } else {
      config
    }
  })
  let spacing = @r.memo(a, fn() {
    @dsp.spacing_error(io.times, a.p.start, a.p.n, a.p.fs)
  })
  @r.effect_on([@r.dep(p), @r.dep(a), @r.dep(spacing)], fn() {
    (io.clear)()
    if spacing > 0.005 {
      return fn() { () }
    }
    let fin = if a.reason != "" {
      @double.not_a_number
    } else {
      a.tones[0].freq
    }
    (io.run)(p, a, selected, fin, fn(result) {
      keep(Some({ p, result, source: a, }))
    })
  })
  let bw = a.p.fs / p.factor.to_double() * p.pass / 2.0
  let initial = @r.memo_all([@r.dep(a), @r.dep(bw)], fn() {
    @dsp.reference_sndr(
      a.power,
      a.df,
      bw,
      a.peak,
      a.dcBins,
      a.radius,
      a.reason == "" && a.frames == 1,
    )
  })
  let issue = if spacing > 0.005 {
    "输入时间间隔与采样率不符，最大偏差 " +
    compact(spacing * 100.0) +
    "%。请按固定采样率重新取样。"
  } else {
    io.error
  }
  let body = if issue != "" {
    h("div", cls("hint warning").set("role", "alert"), [
      glyph("AlertTriangle"),
      txt(issue),
    ])
  } else {
    match out {
      Some(last) if @r.same(last.p, p) && @r.same(last.source, a) =>
        fir_output(io, p, a, last.result, which, show, initial)
      _ => div("card ns-wait", [txt("正在滤波…"), wrap("progress", [])])
    }
  }
  let controls = filter_controls(io, config, p, a, frame, select, set)
  div("lab sar-lab", [
    div("tool-layout", [
      div("tool-main", [body]),
      div("tool-controls", [controls]),
    ]),
  ])
}
