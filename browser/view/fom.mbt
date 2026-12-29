///|
priv struct FomPoint {
  sndr : Double
  bw : Double
  power : Double
}

///|
#export_name("fomPage")
pub fn fom_page(a : Measurement) -> @r.Node {
  let initial : FomPoint = { sndr: 78, bw: 100, power: 85, }
  let (p, set) = tool("fom", initial)
  let (axis, which) = @r.use_state("S")
  let bw = p.bw * 1.0e3
  let power = p.power * 1.0e-6
  let v = @design.fom(p.sndr, bw, power)
  let summary = stats([
    reading("Walden FoM", compact(v.walden, digits=4), unit="fJ/step"),
    reading("Schreier FoM", quantity(v.schreier), unit="dB"),
    reading("ENOB", quantity(v.bits), unit="bit"),
    reading("等效采样率", frequency(2.0 * bw)),
  ])
  let s = axis == "S"
  let data = @design.fom_sweep(p.sndr, bw, power, s)
  let position = @math.log10(p.power)
  let plot = graph(
    [line_data(if s { "Schreier" } else { "Walden" }, data)],
    "功耗 (µW · 对数)",
    if s {
      "dB"
    } else {
      "fJ/step"
    },
    x0=position - 1.0,
    x1=position + 1.0,
    log=true,
  )
  let tabs = segments([("S", "Schreier"), ("W", "Walden")], axis, which)
  let chart = panel_view("功耗对 FoM 的影响", [plot], action=tabs)
  let notes = panel_view(
    "计算口径",
    [
      div("card-text", [
        plain("p", "ENOB = (SNDR − 1.76) / 6.02"),
        plain("p", "Walden = P / (2 × BW × 2ᴱᴺᴼᴮ)，越低越好。"),
        plain("p", "Schreier = SNDR + 10 log₁₀(BW / P)，越高越好。"),
        plain(
          "p", "公式中带宽使用 Hz，功耗使用 W。这里使用 SNDR 口径，过采样时采用有效采样率 2 × BW。与其他论文比较前请核对功耗边界及使用的是 DR 还是 SNDR。",
        ),
      ]),
    ],
    mark="Info",
  )
  let fill = cls("button primary full-btn")
    .set("disabled", !a.sndr.is_finite())
    .set("onClick", fn() {
      set({
        ..p,
        sndr: numeric_value(compact(a.sndr, digits=3)),
        bw: a.p.fs / 2.0 / a.p.osr / 1000.0,
      })
    })
  let inputs = panel_view(
    "性能参数",
    [
      setting(
        "信噪失真比",
        p.sndr,
        fn(sndr) { set({ ..p, sndr, }) },
        unit="dB",
        min=-100,
        max=220,
      ),
      setting(
        "有效带宽",
        p.bw,
        fn(bw) { set({ ..p, bw, }) },
        unit="kHz",
        min=1.0e-10,
      ),
      setting(
        "总功耗",
        p.power,
        fn(power) { set({ ..p, power, }) },
        unit="µW",
        min=1.0e-8,
      ),
      h("button", fill, [txt("读取当前频谱指标")]),
      plain_note("读取 SNDR 和分析带宽，功耗需要单独填写。"),
    ],
    mark="SlidersHorizontal",
    reset=fn() { set(initial) },
  )
  div("tool-layout", [
    div("tool-main", [summary, chart, notes]),
    div("tool-controls", [inputs]),
  ])
}
