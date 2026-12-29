///|
/// A result keeps the worker-owned arrays intact. Only their identities
/// are used to invalidate the FFT and the comparison with the active file.
pub(all) struct LabRun {
  run : @shaping.LoopRun
  original : @r.Opaque
}

///|
pub(all) struct ComparisonRecord {
  data : Measurement
  other : Measurement?
  name : String
  reason : String
}

///|
pub(all) struct ImportedLoop {
  config : @shaping.LoopConfig
  sar : @sar.Config?
}

///|
pub(all) struct LabHost {
  driver : ScanDriver
  noise : Bool
  current : Measurement
  available : Int32
  name : String
  launch : (String, (LabRun) -> Unit, (String) -> Unit) -> () -> Unit
  analyze : (@r.Opaque) -> ComparisonRecord
  save_config : (@shaping.LoopConfig) -> @r.Props
  load : (@r.File, (ImportedLoop) -> Unit, (String) -> Unit) -> Unit
  array : (@sar.Config) -> Unit
  modal : (() -> Unit, @r.Node) -> @r.Node
  add : (Measurement, String) -> Unit
  download : (Measurement) -> Unit
  notify : (String) -> Unit
}

///|
priv struct LabResult {
  raw : LabRun
  measured : ComparisonRecord
  theory : @shaping.Theory
}

///|
priv struct Simulation {
  key : @r.Opaque
  raw : LabRun?
  problem : String
}

///|
fn use_lab_run(io : LabHost, compare : String) -> Simulation {
  let keys : FixedArray[@r.Opaque] = [
    @r.dep(io.driver.p),
    @r.dep(io.driver.sar),
    @r.dep(compare),
  ]
  let key = @r.memo_all(keys, fn() { @r.dep(attrs()) })
  let initial : Simulation = { key, raw: None, problem: "", }
  let (result, keep) = @r.use_state(initial)
  @r.effect_on([key], fn() {
    keep(initial)
    let mut cancel = fn() { () }
    let timer = @r.after(45, fn() {
      cancel = (io.launch)(
        compare,
        fn(raw) { keep({ ..initial, raw: Some(raw), }) },
        fn(problem) { keep({ ..initial, problem, }) },
      )
    })
    fn() {
      timer()
      cancel()
    }
  })
  if @r.same(result.key, key) {
    result
  } else {
    initial
  }
}

///|
fn lab_toolbar(
  io : LabHost,
  a : @sar.Network,
  result : LabResult?,
  ui : LabUI,
  view : String,
  mobile : Bool,
  open : (Bool) -> Unit,
) -> @r.Node {
  let views = segments(
    [
      ("spectrum", "频谱对照"),
      ("transfer", "环路响应"),
      ("probe", "逐拍回放"),
      ("scan", "参数对照"),
    ],
    view,
    fn(next) {
      (ui.show)(next)
      open(false)
    },
  )
  let options = toolbar_action(
    "plain ns-toggle",
    "SlidersHorizontal",
    if mobile {
      "查看结果"
    } else {
      "仿真参数"
    },
    fn() { open(!mobile) },
  )
  let load = lab_file(io, fn(v) {
    if v.sar is Some(sar) {
      (io.array)(sar)
    }
    (io.driver.apply)(v.config)
    (ui.show)("spectrum")
    open(false)
    (io.notify)("设计已载入，正在重新计算")
  })
  let save = cls("plain")
    .set("disabled", result is None)
    .set("onClick", fn() {
      if result is Some(value) {
        save_lab_design(io, a, value)
      }
    })
  let send = cls("button primary sm")
    .set("disabled", result is None)
    .set("onClick", fn() {
      if result is Some(value) {
        (io.add)(value.measured.data, "fft")
      }
    })
  let actions = div("lab-actions", [
    options,
    load,
    h("button", save, [glyph("Download"), txt("导出设计")]),
    h("button", send, [txt("送入频谱分析 "), glyph("ArrowRight")]),
  ])
  h("div", cls("card lab-bar ns-bar").set("data-manual-view", view), [
    views, actions,
  ])
}

///|
priv struct ScanPanel {
  driver : ScanDriver
  noise : Bool
}

///|
fn lab_scan(o : ScanPanel) -> @r.Node {
  loop_scan(o.driver, o.noise)
}

///|
fn lab_view(
  io : LabHost,
  a : @sar.Network,
  result : LabResult?,
  ui : LabUI,
  view : String,
  problem : String,
) -> @r.Node {
  let p = io.driver.p
  if view == "scan" {
    let driver = {
      ..io.driver,
      apply: fn(config) {
        (io.driver.apply)(config)
        (ui.show)("spectrum")
      },
    }
    return @r.render(lab_scan, { driver, noise: io.noise, })
  }
  guard result is Some(value) else {
    if problem != "" {
      return h("div", cls("hint warning").set("role", "alert"), [
        glyph("AlertTriangle"),
        txt(problem),
      ])
    }
    return div("card ns-wait", [
      txt(
        "正在计算 " +
        ticks_text(p.n) +
        " 个样本的逐拍判决与反馈…",
      ),
      wrap("progress", []),
    ])
  }
  let fs = value.measured.data.p.fs
  let content = match view {
    "transfer" => loop_response(p, value.theory, fs)
    "probe" => @r.render(probe_page, { p, r: value.raw.run, a, fs, })
    _ => lab_spectrum(io, a, value, ui)
  }
  @r.fragment([lab_summary(io, a, value, ui.label), content])
}

///|
#export_name("loopLab")
pub fn loop_lab(io : LabHost) -> @r.Node {
  let p = io.driver.p
  let sar = io.driver.sar
  let (view, show) = @r.use_state("spectrum")
  let (band, zoom) = tool("ns-band", false)
  let (compare, change) = @r.use_state(if io.noise { "quiet" } else { "sar" })
  let (overlay, draw) = @r.use_state("reference")
  let (mobile, open) = @r.use_state(false)
  let mut label = ""
  for pair in lab_baselines {
    if pair.0 == compare {
      label = pair.1
      break
    }
  }
  let ui : LabUI = { compare, overlay, label, band, zoom, draw, change, show, }
  let a = @r.memo_all([@r.dep(p), @r.dep(sar)], fn() {
    let c = @shaping.array_config(p, sar)
    @sar.build(c, c.seed).unwrap()
  })
  let state = use_lab_run(io, compare)
  let result : LabResult? = @r.memo_all(
    [@r.dep(state.raw), @r.dep(a), @r.dep(io.current)],
    fn() {
      guard state.raw is Some(raw) else { return None }
      let measured = (io.analyze)(raw.original)
      guard @shaping.theory(p, a.c.bits, measured.data.enbw) is Some(theory) else {
        return None
      }
      Some({ raw, measured, theory, })
    },
  )
  let toolbar = lab_toolbar(io, a, result, ui, view, mobile, open)
  let main = h(
    "div",
    cls("tool-main").set("aria-busy", result is None && state.problem == ""),
    [lab_view(io, a, result, ui, view, state.problem)],
  )
  let controls = loop_controls(p, a, io.driver.apply, io.noise, false)
  let style = "lab sar-lab ns-lab" +
    (if mobile { " ns-mobile-options" } else { "" })
  div(style, [toolbar, div("tool-layout", [main, controls])])
}
