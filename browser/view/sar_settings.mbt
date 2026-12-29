///|
pub(all) struct SharedDesign {
  id : String
  initial : @sar.Config
  build : (@sar.Config) -> @sar.Network
  classic : @r.Node
  page : (@sar.Network, (@r.Props) -> Unit) -> @r.Node
  editor : (@sar.Config, (@sar.Config) -> Unit, () -> Unit) -> @r.Node
  simulate : () -> Unit
}

///|
extern "js" fn apply_change(c : @sar.Config, fields : @r.Props) -> @sar.Config =
  #| (config,fields)=>({...config,...fields})

///|
#export_name("sarLab")
pub fn sar_lab(io : SharedDesign) -> @r.Node {
  let (config, set) = tool("sar-lab", io.initial)
  let a = @r.memo(config, fn() { (io.build)(config) })
  let (editing, show) = @r.use_state(false)
  let (classic, toggle) = @r.use_state(false)
  let id = io.id
  let available = id == "cdac" || id == "sar"
  let sections = ["", "单段", "两段桥接", "三段桥接"]
  let title = if classic {
    "独立基础模型"
  } else {
    config.bits.to_string() +
    " bit · " +
    a.n.to_string() +
    " 拍 · " +
    sections[config.sections]
  }
  let detail = if classic {
    "使用独立的参数，用于分段排布或理想转换演示"
  } else {
    decimal(config.vref) +
    " V · " +
    decimal(config.fs) +
    " MS/s · Cu " +
    decimal(config.cu) +
    " fF · σ " +
    decimal(config.sigma) +
    "% · 种子 " +
    config.seed.to_string()
  }
  let name = div("lab-source", [
    h("span", cls("lab-icon"), [glyph("CircuitBoard")]),
    wrap("div", [plain("strong", title), plain("small", detail)]),
  ])
  let basic = if available {
    let text = if classic {
      "返回共享设计"
    } else if id == "sar" {
      "基础演示"
    } else {
      "温度计与排布"
    }
    toolbar_action("button sm", "", text, fn() { toggle(!classic) })
  } else {
    @r.empty()
  }
  let choices = if classic {
    @r.empty()
  } else {
    let calibration = id == "calibration"
    let link = cls("button sm").set(
      "href",
      if calibration {
        "#cdac"
      } else {
        "#calibration"
      },
    )
    @r.fragment([
      if available {
        send_to("NS-SAR 闭环", io.simulate)
      } else {
        @r.empty()
      },
      h("a", link, [
        txt(if calibration { "查看阵列" } else { "数字校准" }),
        glyph("ArrowRight"),
      ]),
      toolbar_action("button primary sm", "SlidersHorizontal", "设计参数", fn() {
        show(true)
      }),
    ])
  }
  let header = div("card lab-bar", [name, div("lab-actions", [basic, choices])])
  let body = if classic {
    io.classic
  } else {
    (io.page)(a, fn(patch) { set(apply_change(config, patch)) })
  }
  let editor = if editing {
    (io.editor)(config, set, fn() { show(false) })
  } else {
    @r.empty()
  }
  let props = cls("lab sar-lab")
  if classic {
    ignore(props.set("data-manual-view", "classic"))
  }
  h("div", props, [header, body, editor])
}

///|
fn weight_list(values : FixedArray[Double]) -> String {
  values.iter().map(decimal).join(", ")
}

///|
pub(all) struct SarSettings {
  c : @sar.Config
  defaults : () -> @sar.Config
  commit : (@sar.Config) -> Unit
  close : () -> Unit
  save : (@sar.Config) -> Unit
  load : (@r.File, (@sar.Config) -> Unit, (String) -> Unit) -> Unit
}

///|
#export_name("sarSettings")
pub fn sar_settings(io : SarSettings) -> @r.Node {
  let (v, set) = @r.use_state(io.c)
  let (text, edit) = @r.use_initial(fn() { weight_list(io.c.weights) })
  let (error, warn) = @r.use_state("")
  let file = @r.element_ref()
  fn replace(c : @sar.Config) -> Unit {
    set(c)
    edit(weight_list(c.weights))
    warn("")
  }
  fn preset(bits : Int32, extra : Int32) -> Unit {
    let weights = @sar.weights(bits, extra)
    replace(v.with_weights(bits, weights))
  }
  fn apply(exporting : Bool) -> Unit {
    guard @sar.parse_weights(text, @wave.decimal) is Some(w) else {
      warn("请使用逗号或空格分隔有限数值。")
      return
    }
    let changed = w.length() != v.weights.length() ||
      !@session.same_samples(w, v.weights)
    let next = if changed { v.with_weights(v.bits, w) } else { v }
    let issue = next.issue()
    if issue != "" {
      warn(issue)
      return
    }
    if exporting {
      (io.save)(next)
    } else {
      (io.commit)(next)
      (io.close)()
    }
  }
  let resolution = setting(
    "目标分辨率",
    v.bits.to_double(),
    fn(bits) { preset(bits.to_int(), v.weights.length() - v.bits) },
    unit="bit",
    min=4,
    max=14,
    step="1",
  )
  let reference = setting(
    "参考电压",
    v.vref,
    fn(vref) { set({ ..v, vref, }) },
    unit="V",
    min=0.01,
    max=20,
  )
  let rate = setting(
    "采样率",
    v.fs,
    fn(fs) { set({ ..v, fs, }) },
    unit="MS/s",
    min=0.001,
    max=1.0e5,
  )
  let presets = FixedArray::makei(5, fn(i) {
    let label = if i == 0 { "二进制" } else { "+" + i.to_string() + " 拍" }
    h(
      "button",
      cls("button sm").set("key", i).set("onClick", fn() { preset(v.bits, i) }),
      [txt(label)],
    )
  })
  let weights = attrs()
    .set("aria-label", "自定义位权")
    .set("value", text)
    .set("rows", 2)
    .set("onChange", fn(e : @r.Event) { edit(e.value()) })
  let inputs = div("sar-fields", [
    setting(
      "单位电容",
      v.cu,
      fn(cu) { set({ ..v, cu, }) },
      unit="fF",
      min=0.01,
      max=10000,
    ),
    setting(
      "单位失配 σ",
      v.sigma,
      fn(sigma) { set({ ..v, sigma, }) },
      unit="%",
      min=0,
      max=30,
    ),
    setting(
      "失配种子",
      v.seed.to_double(),
      fn(i) { set({ ..v, seed: i.to_int(), }) },
      min=1,
      max=1.0e8,
      step="1",
    ),
  ])
  let warning = if error == "" {
    @r.empty()
  } else {
    h("div", cls("error-text").set("role", "alert"), [txt(error)])
  }
  let upload = attrs()
    .set("type", "file")
    .set("hidden", true)
    .set("aria-label", "导入 SAR 设计")
    .set("accept", ".json")
    .set("ref", file)
    .set("onChange", fn(e : @r.Event) {
      if e.file() is Some(f) {
        if f.size > 65536.0 {
          warn("设计文件过大。")
        } else {
          (io.load)(f, replace, warn)
        }
      }
    })
  let footer = div("inline-actions", [
    toolbar_action("plain", "RotateCcw", "恢复示例", fn() {
      replace((io.defaults)())
    }),
    div("lab-actions", [
      toolbar_action("button sm", "Upload", "读取 JSON", fn() {
        file.current.click()
      }),
      toolbar_action("button sm", "FileDown", "导出设计", fn() {
        apply(true)
      }),
      toolbar_action("button primary", "", "应用设计", fn() { apply(false) }),
    ]),
  ])
  div("stack sar-settings", [
    div("sar-fields", [resolution, reference, rate]),
    div("inline-actions", [
      plain("b", "数字位权 · 从第一拍到最后一拍"),
      div("lab-actions", presets),
    ]),
    h("textarea", weights, []),
    note(
      "一项对应一次比较，单位为目标 LSB。支持 N 至 N + 4 项，顺序即试探顺序。切换预设或重写位权将重置逐位修调、自定义开关序列和手动校准系数。",
    ),
    inputs,
    div("hint", [
      txt(
        "六个实验页共用此设计。默认示例为 10 bit、12 次比较，D1 带 +0.3% 系统偏差。工程文件会保存设计参数与已导入的实验数据。",
      ),
    ]),
    warning,
    h("input", upload, []),
    footer,
  ])
}
