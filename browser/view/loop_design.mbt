///|
fn lab_file(io : LabHost, apply : (ImportedLoop) -> Unit) -> @r.Node {
  let input = @r.element_ref()
  let empty : ImportedLoop? = None
  let (pending, select) = @r.use_state(empty)
  let (problem, warn) = @r.use_state("")
  let generation = @r.use_ref(0)
  @r.mount(fn() { fn() { generation.current += 1 } })
  fn close() -> Unit {
    generation.current += 1
    select(None)
    warn("")
  }
  fn load(e : @r.Event) -> Unit {
    guard e.file() is Some(file) else { return }
    close()
    if file.size > 131072.0 {
      warn("设计文件过大。")
      return
    }
    let k = generation.current
    (io.load)(file, fn(v) { if generation.current == k { select(Some(v)) } }, fn(
      reason,
    ) {
      if generation.current == k {
        warn(reason)
      }
    })
  }
  let chooser = attrs()
    .set("type", "file")
    .set("hidden", true)
    .set("ref", input)
    .set("accept", ".json")
    .set("aria-label", "选择闭环设计文件")
    .set("onChange", load)
  let content = match pending {
    Some(v) => {
      let p = v.config
      let bits = match v.sar {
        Some(sar) => sar.bits
        None => p.bits
      }
      let title = @shaping.architecture_label(p.architecture) +
        " · " +
        bits.to_string() +
        " bit · OSR " +
        p.osr.to_string()
      let notice = if v.sar is Some(_) {
        "此设计也将更新共享 SAR 阵列，请重新核对已载入的外部判决记录。"
      } else {
        "独立二进制阵列，保留共享 SAR 设计。"
      }
      @r.fragment([
        plain("b", title),
        note("将替换当前闭环设置并重新仿真。" + notice),
        toolbar_action("button primary", "", "应用闭环设计", fn() {
          apply(v)
          close()
        }),
      ])
    }
    None => h("div", cls("error-text").set("role", "alert"), [txt(problem)])
  }
  let modal = if problem != "" || pending is Some(_) {
    (io.modal)(
      close,
      div("stack", [content, toolbar_action("button", "", "取消", close)]),
    )
  } else {
    @r.empty()
  }
  @r.fragment([
    h("input", chooser, []),
    toolbar_action("plain", "Upload", "读入设计", fn() {
      input.current.click()
    }),
    modal,
  ])
}

///|
/// Maintain the schema of NS_design.json version 1, including the
/// polynomial aliases A and B and the optional shared physical array.
fn save_lab_design(io : LabHost, a : @sar.Network, result : LabResult) -> Unit {
  let p = io.driver.p
  let r = result.raw.run
  let data = result.measured.data
  let t = result.theory.t
  let file = attrs()
    .set("kind", "ADC-Studio-NS")
    .set("version", 1)
    .set("config", (io.save_config)(p))
  if p.shared {
    ignore(file.set("sar", io.driver.sar))
  }
  let ntf = attrs()
    .set("a", t.a)
    .set("numerator", t.numerator)
    .set("denominator", t.denominator)
    .set("ciOrder", t.ciOrder)
    .set("ciGain", t.ciGain)
    .set("poles", t.poles)
    .set("B", t.ef_num)
    .set("A", t.ef_den)
  let model = attrs()
    .set("weights", a.actual)
    .set("shift", a.shift)
    .set("decay", a.decay)
    .set("lsb_V", a.c.vref / (1 << a.c.bits).to_double())
    .set("fs_Hz", a.c.fs * 1.0e6)
    .set("fin_Hz", r.fin)
    .set("ntf", ntf)
  let values = attrs()
    .set("sndr", data.sndr)
    .set("sfdr", data.sfdr)
    .set("enob", data.enob)
    .set("clips", r.clips)
    .set("limited", r.limited)
    .set("rail", r.rail)
    .set("startup", r.startup)
    .set("peak", r.peak)
    .set("rms", r.rms)
    .set("sqnr", result.theory.sqnr)
  @r.save_text(
    "NS_design.json",
    pretty_json(file.set("model", model).set("result", values)),
    "application/json",
  )
}
