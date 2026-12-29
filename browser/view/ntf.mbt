///|
fn plain_note(s : String) -> @r.Node {
  h("p", cls("small-note"), [txt(s)])
}

///|
fn transfer_terms(terms : FixedArray[Double]) -> String {
  let powers = ["", " z⁻¹", " z⁻²", " z⁻³"]
  let mut out = ""
  for i in 0..<terms.length() {
    let b = terms[i]
    if b.abs() < 1.0e-7 {
      continue
    }
    if i > 0 {
      out += if b > 0.0 { " + " } else { " − " }
    }
    if i == 0 || (b.abs() - 1.0).abs() >= 1.0e-7 {
      out += compact(b.abs(), digits=5)
    }
    out += powers[i]
  }
  out
}

///|
fn root_response(r : @shaping.Design, resp : @shaping.NtfResponse) -> @r.Node {
  let (mode, view) = @r.use_state("mag")
  let (log, scale) = @r.use_state(true)
  let mag = mode == "mag"
  let values = @r.memo_all(
    [@r.dep(r), @r.dep(resp), @r.dep(mode), @r.dep(log)],
    fn() {
      if log {
        r.log_response(mag)
      } else if mag {
        resp.mag
      } else {
        resp.phase
      }
    },
  )
  let range = extent(values)
  let low = if mag {
    Double::max(-160.0, (range.low / 20.0).floor() * 20.0)
  } else {
    -180.0
  }
  let high = if mag {
    Double::max(20.0, (range.high / 20.0).ceil() * 20.0)
  } else {
    180.0
  }
  div("root-response", [
    div("inline-actions", [
      plain("h3", "NTF 响应"),
      segments([("mag", "幅频"), ("phase", "相频")], mode, view, small=true),
    ]),
    graph(
      [line_data(if mag { "幅度" } else { "相位" }, values)],
      if log {
        "f / fs（对数）"
      } else {
        "f / fs"
      },
      if mag {
        "dB"
      } else {
        "deg"
      },
      log~,
      x0=if log { -4.0 } else { 0.0 },
      x1=if log { @math.log10(0.5) } else { 0.5 },
      min=low,
      max=high,
    ),
    toggle("对数频率轴", log, scale),
  ])
}

///|
extern "js" fn pretty_json(data : @r.Props) -> String =
  #| data => JSON.stringify(data,null,2)

///|
fn ntf_transfer_panel(
  r : @shaping.Design,
  resp : @shaping.NtfResponse,
  stable : Bool,
  bits : Int32,
  osr : Int32,
  stim : Double,
) -> @r.Node {
  fn download() -> Unit {
    let file = attrs()
      .set("osr", osr)
      .set("bits", bits)
      .set("stim", stim)
      .set("zeros", r.zeros)
      .set("poles", r.poles)
      .set("numerator", resp.num)
      .set("denominator", resp.den)
    @r.save_text("ntf.json", pretty_json(file), "application/json")
  }
  let message = if stable {
    "所有极点在单位圆内。理论值按满量程正弦、独立白量化误差与数值带内积分估算，未验证非线性环路稳定性。"
  } else {
    "存在位于单位圆上或圆外的极点，请重新检查线性模型，暂不报告理论 SQNR。"
  }
  panel_view(
    "传递函数",
    [
      div("transfer", [
        plain("b", "NTF(z) ="),
        wrap("div", [
          plain("span", transfer_terms(resp.num)),
          plain("span", transfer_terms(resp.den)),
        ]),
      ]),
      div(if stable { "hint " } else { "hint warning" }, [
        glyph(if stable { "Info" } else { "AlertTriangle" }),
        txt(message),
      ]),
      h("p", cls("small-note").set("style", attrs().set("marginTop", 13)), [
        txt(
          "若误差定义为量化输出减量化输入，且量化器输入为 x − H(z)e，单位 STF 下候选误差反馈滤波器为 H(z) = 1 − NTF(z)。实际电路还需检查系数、延时、满幅过载与稳定性。",
        ),
      ]),
    ],
    mark="ChartNoAxesCombined",
    action=toolbar_action("plain", "Download", "导出系数", download),
  )
}

///|
pub(all) struct NtfInterface {
  measure : (FixedArray[Double], Int32, Int32, Int32) -> Measurement
  add : (Measurement) -> Unit
  download : (Measurement) -> Unit
  send : (@shaping.Design, Int32, Int32, Double) -> Unit
  notify : (String) -> Unit
}

///|
priv struct ClosedFeedback {
  a : Measurement
  theory : FixedArray[Double]
  peak : Double
  clipped : Int32
}

///|
fn closed_feedback(
  result : ClosedFeedback?,
  stim : Double,
  io : NtfInterface,
) -> @r.Node {
  guard result is Some(measured) else {
    return div("hint warning", [
      glyph("AlertTriangle"),
      txt(
        "当前结构线性极点不稳定，或闭环信号超过 32 FS，已暂停闭环结果展示。请调整零极点或减小输入幅度。",
      ),
    ])
  }
  let a = measured.a
  let summary = if measured.clipped > 0 {
    "过载 " + measured.clipped.to_string() + " 点"
  } else {
    "带内 SNDR " + quantity(a.sndr) + " dB"
  }
  let spectrum : SpectrumInput = {
    a,
    id: "custom-ntf",
    overlay: measured.theory,
    comparison: "",
    overlay_peak: -@double.infinity,
    theory: true,
    markers: false,
    floor: false,
    band: false,
    multi: None,
    focus: None,
    depth: 160.0,
    download: fn() { (io.download)(a) },
  }
  @r.fragment([
    div("card studio-actions", [
      plain("b", "闭环验证"),
      plain("span", summary),
      h(
        "button",
        cls("button sm primary").set("onClick", fn() { (io.add)(a) }),
        [txt("送入频谱分析"), glyph("ArrowRight")],
      ),
    ]),
    @r.render(interactive_spectrum, spectrum),
    div("hint", [
      glyph("Info"),
      txt(
        "紫线表示白量化误差通过 NTF 后的单频点期望电平。蓝线来自 H = 1 − NTF 的闭环均匀量化器，16 MS/s、16,384 点。输入 " +
        decimal(stim) +
        " dBFS，最大反馈 " +
        compact(measured.peak) +
        " LSB。有限长度、闲置音和过载会造成与白噪声预测的偏差。",
      ),
    ]),
  ])
}

///|
fn rate_selector(osr : Int32, change : (Int32) -> Unit) -> @r.Node {
  let options = FixedArray::makei(7, fn(i) {
    let value = (2 << i).to_string()
    OptionItem::{ value, label: value + "×", }
  })
  input_group(
    "过采样率 OSR",
    choice(
      options,
      osr.to_string(),
      "过采样率 OSR",
      fn(key) { change(numeric_value(key).to_int()) },
      false,
    ),
  )
}

///|
#export_name("ntfDesigner")
pub fn ntf_designer(io : NtfInterface) -> @r.Node {
  let (r, set) = tool("roots", @shaping.preset(2).unwrap())
  let (active, choose) = @r.use_state(0)
  let (osr, over) = tool("root-osr", 16)
  let (bits, bit) = tool("root-bits", 8)
  let (stim, stimulus) = tool("ntf-level", -6.0)
  let (bound, cap) = tool("search-max", 2.0)
  let n = r.zeros.length()
  let editor : RootEditor = {
    design: r,
    selected: active,
    choose,
    change: set,
  }
  let resp = @r.memo_all([@r.dep(r), @r.dep(osr), @r.dep(bits)], fn() {
    @shaping.response(r.zeros, r.poles, osr.to_double(), bits)
  })
  let radius = r.max_radius()
  let stable = radius < 1.0
  let result : ClosedFeedback? = @r.memo_all([@r.dep(resp), @r.dep(stim)], fn() {
    if !stable {
      return None
    }
    let nfft = 16384
    guard @shaping.feedback(
        resp.den,
        resp.num,
        bits,
        osr.to_double(),
        stim,
        nfft,
      )
      is Some(s) else {
      return None
    }
    let a = (io.measure)(s.samples, bits, osr, n)
    Some({
      a,
      theory: r.noise_bins(nfft, bits),
      clipped: s.clipped,
      peak: s.peak,
    })
  })
  fn search() -> Unit {
    match r.search_poles(osr, bits, bound) {
      Some(next) => {
        set(next)
        choose(n)
        (io.notify)("已选取网格内带内噪声最低的一组候选极点")
      }
      None =>
        (io.notify)(
          "没有满足峰值约束的候选，请放宽约束或调整零点",
        )
    }
  }
  let summary = stats([
    reading(
      "理论 SQNR",
      if stable {
        quantity(resp.sqnr)
      } else {
        "—"
      },
      unit="dB",
    ),
    reading(
      "带内量化噪声",
      if stable {
        compact(resp.noise * 1.0e6, digits=4)
      } else {
        "—"
      },
      unit="µFS rms",
    ),
    reading("最大 |NTF|", compact(resp.peak)),
    reading("最大极点模", compact(radius, digits=4)),
  ])
  let main = div("tool-main", [
    summary,
    h("section", cls("card roots-wrap"), [
      root_plane(editor),
      root_response(r, resp),
    ]),
    ntf_transfer_panel(r, resp, stable, bits, osr, stim),
    closed_feedback(result, stim, io),
  ])
  fn order(k : Int32) -> Unit {
    set(@shaping.preset(k).unwrap())
    choose(0)
  }
  let setup = panel_view(
    "零极点设置",
    [
      input_group(
        "整形阶数",
        segments(
          [("1", "一阶"), ("2", "二阶"), ("3", "三阶")],
          n.to_string(),
          fn(key) { order(numeric_value(key).to_int()) },
        ),
      ),
      root_coordinates(editor),
      rate_selector(osr, over),
      range_field("量化位数", 1, 16, 1, bits.to_double(), "bit", fn(v) {
        bit(v.to_int())
      }),
      range_field("闭环测试幅度", -40, -0.5, 0.5, stim, "dBFS", stimulus),
    ],
    mark="SlidersHorizontal",
    reset=fn() {
      order(2)
      over(16)
      bit(8)
      cap(2.0)
      stimulus(-6.0)
    },
  )
  let send = cls("button primary full-btn")
    .set("disabled", !stable || bits < 4 || bits > 14)
    .set("onClick", fn() { (io.send)(r, bits, osr, stim) })
  let validation = panel_view("逐拍验证", [
    h("button", send, [txt("送入架构仿真"), glyph("ArrowRight")]),
    plain_note(
      "以当前零极点、OSR 和激励新建独立二进制闭环，替换上次仿真配置。支持 4–14 bit 和单位圆内的极点。",
    ),
  ])
  let optimize = panel_view(
    "极点搜索",
    [
      range_field("峰值上限", 1.1, 6, 0.1, bound, "", cap),
      toolbar_action(
        "button primary full-btn", "", "搜索候选极点", search,
      ),
      plain_note(
        "固定零点，在离散网格内最小化带内量化噪声。三阶时第三极点固定为 0.2，仅搜索前两极点。",
      ),
    ],
    mark="Sparkles",
  )
  div("tool-layout", [main, div("tool-controls", [setup, validation, optimize])])
}
