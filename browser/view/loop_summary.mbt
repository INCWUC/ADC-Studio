///|
fn lab_warning(
  p : @shaping.LoopConfig,
  a : @sar.Network,
  value : LabResult,
  apply : (@shaping.LoopConfig) -> Unit,
) -> @r.Node {
  let r = value.raw.run
  let reason = value.measured.data.reason
  let bad_timing = p.shared && a.n.to_double() * a.c.time > 1000.0 / a.c.fs
  let clipped = r.clips + r.limited + r.rail > 0
  if !clipped && !bad_timing && r.startup == 0 && reason == "" {
    return @r.empty()
  }
  let resolution = if reason != "" {
    let action = if p.n < 65536 {
      toolbar_action("plain", "", "增至 " + ticks_text(p.n * 2) + " 点", fn() {
        apply(p.rescale(p.n * 2, p.osr))
      })
    } else {
      @r.empty()
    }
    wrap("p", [txt(reason + "。请调整频点、窗或点数。"), action])
  } else {
    @r.empty()
  }
  let timing = if bad_timing {
    plain(
      "p", "每次转换的总建立时间已超过采样周期，当前时序不可行。",
    )
  } else {
    @r.empty()
  }
  let limits = if clipped {
    plain(
      "p",
      "比较输入越界 " +
      ticks_text(r.clips) +
      " 点，反馈或积分限幅 " +
      ticks_text(r.limited) +
      " 点，数字限幅 " +
      ticks_text(r.rail) +
      " 点。指标包含削顶影响。",
    )
  } else {
    @r.empty()
  }
  let startup = if r.startup > 0 {
    plain(
      "p",
      "丢弃的启动段中另有 " +
      ticks_text(r.startup) +
      " 点越界或限幅。",
    )
  } else {
    @r.empty()
  }
  h("div", cls("hint warning").set("role", "status"), [
    glyph("AlertTriangle"),
    wrap("div", [resolution, timing, limits, startup]),
  ])
}

///|
fn lab_summary(
  io : LabHost,
  a : @sar.Network,
  result : LabResult,
  label : String,
) -> @r.Node {
  let p = io.driver.p
  let data = result.measured.data
  let delta = match result.measured.other {
    Some(other) => data.sndr - other.sndr
    None => @double.not_a_number
  }
  let change = (if delta > 0.0 { "+" } else { "" }) + quantity(delta)
  let readings = stats([
    reading("带内 SNDR", quantity(data.sndr), unit="dB"),
    reading("有效位数", quantity(data.enob), unit="bit"),
    reading("相对" + label, change, unit="dB"),
    reading("反馈峰值", compact(result.raw.run.peak), unit="LSB"),
  ])
  let masked = if p.shared && p.omit.length() > 0 {
    let omitted = FixedArray::makei(p.omit.length(), fn(i) {
      @shaping.omission_label(p.omit[i])
    })
    div("hint ns-omitted", [
      plain("span", "本次仿真已关闭" + omitted[:].join("、") + "。"),
      toolbar_action("plain", "", "恢复阵列误差", fn() {
        (io.driver.apply)({ ..p, omit: [], })
      }),
    ])
  } else {
    @r.empty()
  }
  @r.fragment([readings, masked, lab_warning(p, a, result, io.driver.apply)])
}

///|
fn lab_compare(io : LabHost, result : LabResult) -> @r.Node {
  let m = result.measured
  let current = io.current
  let cp = current.p
  let p = io.driver.p
  let record = note(
    io.name +
    " · " +
    frequency(cp.fs) +
    " · 主峰 " +
    frequency(current.signalHz, digits=5) +
    " · 从样本 " +
    ticks_text(cp.start) +
    " 开始。",
  )
  let report = match m.other {
    Some(other) =>
      div("ns-readout", [
        readout("码流电平 ", quantity(other.tones[0].db) + " dBFS"),
        readout("仿真电平 ", quantity(m.data.tones[0].db) + " dBFS"),
      ])
    None => h("div", cls("hint warning").set("role", "alert"), [txt(m.reason)])
  }
  let align = match
    p.align_to(cp.fs, cp.n, io.available, cp.win, cp.osr, current.tones[0].freq) {
    Some(plan) =>
      toolbar_action(
        "button sm",
        "",
        "匹配采样率、点数与相干频点",
        fn() { (io.driver.apply)(plan) },
      )
    None => @r.empty()
  }
  panel_view(
    "当前码流",
    [
      record,
      report,
      note(
        "对照取与仿真相同点数的单段，使用相同采样率、窗和积分带宽。请核对满量程与输入幅度。该对照不推断实物的内部环路结构。",
      ),
      align,
    ],
    mark="CircuitBoard",
    action=jump_link("fft", "切换数据"),
  )
}

///|
priv struct LabUI {
  compare : String
  overlay : String
  label : String
  band : Bool
  zoom : (Bool) -> Unit
  draw : (String) -> Unit
  change : (String) -> Unit
  show : (String) -> Unit
}

///|
let lab_baselines : FixedArray[(String, String)] = [
  ("sar", "普通 SAR"),
  ("quiet", "关闭随机噪声"),
  ("nominal", "标称位权"),
  ("source", "当前码流"),
]

///|
fn forward_action(text : String, run : () -> Unit) -> @r.Node {
  h("button", cls("button sm").set("onClick", run), [
    txt(text + " "),
    glyph("ArrowRight"),
  ])
}

///|
fn lab_record(
  io : LabHost,
  a : @sar.Network,
  result : LabResult,
  ui : LabUI,
) -> @r.Node {
  let p = io.driver.p
  let r = result.raw.run
  let data = result.measured.data
  let other = match result.measured.other {
    Some(v) => quantity(v.sndr)
    None => "—"
  }
  let readings = div("ns-readout", [
    readout("对照 SNDR ", other + " dB"),
    readout("白噪声 SQNR ", quantity(result.theory.sqnr) + " dB"),
    readout("残差 RMS ", compact(r.rms, digits=5) + " LSB"),
    readout("采样噪声 ", compact(r.sigma, digits=5) + " LSB"),
  ])
  let summary = a.c.bits.to_string() +
    " bit · 每周期 " +
    a.n.to_string() +
    " 次判决 · 输入 Bin " +
    r.bin.to_string() +
    " · " +
    p.win +
    " 窗 · 丢弃前 " +
    ticks_text(p.warm) +
    " 点。对照组为" +
    ui.label +
    "。"
  let info = if ui.overlay == "theory" {
    "紫线为白量化误差经线性 NTF 整形的期望谱，已计入窗等效噪声带宽。它不包含物理噪声、非线性失真或数字重构误差。"
  } else if p.shared {
    "模拟反馈采用共享阵列的实际位权。数字重构" +
    (if p.quantized { "输出整数码" } else { "保留小数位" }) +
    "，只影响输出。点击逐拍回放可追踪每次转换。"
  } else {
    "独立二进制阵列按理想位权充分建立。切换到共享 SAR，可使用 CDAC 设计器的差分网络、冗余和时序。"
  }
  let actions = div("lab-actions", [
    forward_action("检查残差", fn() { (ui.show)("probe") }),
    forward_action(
      if io.noise {
        "逐项关闭误差"
      } else {
        "比较九种架构"
      },
      fn() { (ui.show)("scan") },
    ),
    forward_action("数字抽取", fn() { (io.add)(data, "decimate") }),
  ])
  let download = toolbar_action("plain", "Download", "完整码流", fn() {
    loop_nodes(r, a, data.p.fs)
  })
  panel_view(
    "闭环记录 · " + @shaping.architecture_label(p.architecture),
    [readings, note(summary), div("hint", [glyph("Info"), txt(info)]), actions],
    mark="CircuitBoard",
    action=download,
  )
}

///|
fn lab_spectrum(
  io : LabHost,
  a : @sar.Network,
  result : LabResult,
  ui : LabUI,
) -> @r.Node {
  let measured = result.measured
  let data = measured.data
  let theoretical = ui.overlay == "theory"
  let (overlay, comparison, peak) = match measured.other {
    Some(other) if ui.overlay == "reference" =>
      (other.spectrum, measured.name, other.spectrum[other.globalPeak])
    _ =>
      (
        if theoretical {
          result.theory.expected
        } else {
          []
        },
        "",
        -@double.infinity,
      )
  }
  let plot : SpectrumInput = {
    a: data,
    overlay,
    comparison,
    overlay_peak: peak,
    theory: theoretical,
    multi: None,
    markers: false,
    floor: false,
    band: ui.band,
    id: "loop",
    focus: None,
    depth: 180.0,
    download: fn() { (io.download)(data) },
  }
  let modes = segments(
    [
      ("reference", "对照组"),
      ("theory", "理论噪声"),
      ("none", "仅输出"),
    ],
    ui.overlay,
    ui.draw,
    small=true,
  )
  let actions = div("card studio-actions ns-actions", [
    toggle("仅看带内", ui.band, ui.zoom),
    modes,
    if ui.overlay == "reference" {
      selector("对照组", lab_baselines, ui.compare, ui.change)
    } else {
      @r.empty()
    },
  ])
  @r.fragment([
    @r.render(interactive_spectrum, plot),
    actions,
    if ui.compare == "source" {
      lab_compare(io, result)
    } else {
      @r.empty()
    },
    lab_record(io, a, result, ui),
  ])
}
