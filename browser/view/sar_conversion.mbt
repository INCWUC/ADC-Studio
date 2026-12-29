///|
#export_name("sarTiming")
pub fn sar_timing(a : @sar.Network, patch : (@r.Props) -> Unit) -> @r.Node {
  let c = a.c
  let warning = if a.n.to_double() * c.time > 1000.0 / c.fs {
    div("hint warning", [
      txt("各拍建立时间之和已超过一个采样周期。"),
    ])
  } else {
    @r.empty()
  }
  panel_view(
    "比较与建立",
    [
      setting(
        "建立时间",
        c.time,
        fn(x) { patch(attrs().set("time", x)) },
        unit="ns",
        min=0.001,
        max=100000,
      ),
      setting(
        "时间常数 τ",
        c.tau,
        fn(x) { patch(attrs().set("tau", x)) },
        unit="ns",
        min=0,
        max=10000,
      ),
      setting(
        "比较器失调",
        c.offset,
        fn(x) { patch(attrs().set("offset", x)) },
        unit="LSB",
        min=-100,
        max=100,
      ),
      toggle("冗余区间居中", c.centered, fn(x) {
        patch(attrs().set("centered", x))
      }),
      note(
        "τ 为零时按充分建立处理。居中会把比较门限上移标称重叠宽度的一半，需实际电路支持。",
      ),
      warning,
    ],
    mark="SlidersHorizontal",
    extra="lab-controls",
  )
}

///|
fn decisions_csv(
  a : @sar.Network,
  steps : Array[@sar.Step],
  volts : Double,
) -> FixedArray[FixedArray[@report.Cell]] {
  FixedArray::makei(steps.length() + 1, fn(i) {
    if i == 0 {
      return [
        Text("cycle"),
        Text("trial_V"),
        Text("settled_V"),
        Text("threshold_V"),
        Text("decision"),
        Text("dac_V"),
        Text("residual_V"),
        Text("digital_LSB"),
      ]
    }
    let r = steps[i - 1]
    [
      Numeric(i.to_double()),
      Numeric(r.trial * volts),
      Numeric(r.settled * volts),
      Numeric((r.settled + a.shift[i - 1] - a.c.offset) * volts),
      Numeric(r.decision.to_double()),
      Numeric(r.dac * volts),
      Numeric(r.residual * volts),
      Numeric(r.digital),
    ]
  })
}

///|
fn residue_file(a : @sar.Network) -> Unit {
  guard @sar.sine_record(a, 8192) is Some(record) else { return }
  let fs = a.c.fs * 1.0e6
  let m = (1 << a.c.bits).to_double()
  csv_file(
    "SAR_residue.csv",
    FixedArray::makei(record.samples.length() + 1, fn(i) {
      if i == 0 {
        return [Text("time_s"), Text("output_code"), Text("residual_V")]
      }
      let j = i - 1
      [
        Numeric(j.to_double() / fs),
        Numeric((record.samples[j] + 1.0) * m / 2.0),
        Numeric(record.residual[j]),
      ]
    }),
  )
}

///|
fn switch_playback(
  i : Int32,
  n : Int32,
  running : Bool,
  run : (Bool) -> Unit,
  set : (Int32) -> Unit,
) -> @r.Node {
  fn manual(j : Int32) -> Unit {
    run(false)
    set(j)
  }
  let previous = cls("button sm")
    .set("disabled", i == 0)
    .set("onClick", fn() { manual(i - 1) })
  let next = cls("button sm")
    .set("disabled", i == n - 1)
    .set("onClick", fn() { manual(i + 1) })
  let play = toolbar_action(
    "button primary sm",
    if running {
      "Pause"
    } else {
      "Play"
    },
    if running {
      "暂停"
    } else {
      "播放"
    },
    fn() {
      if i == n - 1 {
        set(0)
      }
      run(!running)
    },
  )
  div("lab-actions", [
    h("button", previous, [glyph("ChevronLeft"), txt("上一步")]),
    play,
    h("button", next, [txt("下一步"), glyph("ChevronRight")]),
    toolbar_action("plain", "", "复位", fn() { manual(0) }),
  ])
}

///|
#export_name("sarConversion")
pub fn sar_conversion(
  a : @sar.Network,
  patch : (@r.Props) -> Unit,
  send : () -> Unit,
) -> @r.Node {
  let c = a.c
  let n = a.n
  let levels = (1 << c.bits).to_double()
  let volts = c.vref / levels
  let (index, set) = @r.use_state(0)
  let (running, run) = @r.use_state(false)
  let i = Int32::min(n - 1, Int32::max(0, index))
  let rows : Array[@sar.Step] = []
  let output = @sar.convert(
    a,
    c.input * levels,
    Some(fn(r) { rows.push(r) }),
    None,
  )
  let current = rows[i]
  @r.effect_on([@r.dep(running), @r.dep(i), @r.dep(n)], fn() {
    if running && i < n - 1 {
      return @r.after(620, fn() { set(i + 1) })
    }
    if running {
      run(false)
    }
    fn() { () }
  })
  let summary = stats([
    reading("输入电压", compact(c.input * c.vref, digits=5), unit="V"),
    reading("当前比较", (i + 1).to_string() + " / " + n.to_string()),
    reading("最终输出码", output.code.to_string()),
    reading(
      "最终残差",
      compact(output.residual * volts * 1000.0, digits=4),
      unit="mV",
    ),
  ])
  let switches = FixedArray::makei(n, fn(j) {
    let name = if i == j { "hot" } else if j < i { "past" } else { "" }
    let p = cls(name)
      .set("key", j)
      .set("aria-pressed", i == j)
      .set("onClick", fn() {
        run(false)
        set(j)
      })
    let value = if j <= i { rows[j].decision.to_string() } else { "·" }
    h("button", p, [plain("small", branch_name(j)), plain("b", value)])
  })
  let register = h(
    "div",
    cls("sar-register").set("style", bank_style(n)),
    switches,
  )
  fn threshold(j : Int32) -> Double {
    (rows[j].settled + a.shift[j] - c.offset) * volts
  }
  let readout = div("code-read", [
    plain("b", branch_name(i)),
    txt("试探 " + compact(current.trial * volts, digits=6) + " V "),
    plain(
      "span",
      "建立误差 " +
      compact(current.settled - current.trial, digits=5) +
      " LSB",
    ),
    plain("span", "判决门限 " + compact(threshold(i), digits=6) + " V"),
    plain("span", "剩余 " + compact(current.residual, digits=4) + " LSB"),
  ])
  let figure = graph(
    [
      line_data("输入", FixedArray::make(n, c.input * c.vref)),
      line_data(
        "已保留 DAC",
        FixedArray::makei(n, fn(j) { rows[j].dac * volts }),
      ),
      line_data("门限", FixedArray::makei(n, threshold)),
    ],
    "比较拍次",
    "V",
    integerTicks=true,
    x0=1,
    x1=n.to_double(),
    points=true,
    step=true,
  )
  let table = csv_action("判决记录", "SAR_decisions.csv", fn() {
    decisions_csv(a, rows, volts)
  })
  let trace = panel_view(
    "逐拍判决",
    [register, readout, figure, switch_playback(i, n, running, run, set)],
    mark="Activity",
    extra="sar-steps",
    action=table,
  )
  let residual = FixedArray::makei(n, fn(j) { rows[j].residual })
  let error = panel_view("转换残差", [
    graph(
      [line_data("输入 − 已保留 DAC", residual)],
      "比较拍次",
      "LSB",
      integerTicks=true,
      x0=1,
      x1=n.to_double(),
      points=true,
    ),
    note(
      "上图按当前输入展示完整转换。下面的码流为独立的 8,192 点相干正弦，残差按输入减去判决后的静态 DAC 输出计算。",
    ),
    div("lab-actions", [
      toolbar_action("button sm", "", "导出残差码流", fn() {
        residue_file(a)
      }),
      h("button", cls("button primary sm").set("onClick", send), [
        txt("送入频谱分析"),
        glyph("ArrowRight"),
      ]),
    ]),
  ])
  let input = setting(
    "输入电平",
    @format.significant(c.input * c.vref, 10),
    fn(v) {
      patch(attrs().set("input", v / c.vref))
      set(0)
    },
    unit="V",
    min=0,
    max=c.vref,
  )
  div("tool-layout", [
    div("tool-main", [summary, trace, error]),
    div("tool-controls", [
      panel_view("转换输入", [input]),
      sar_timing(a, patch),
    ]),
  ])
}
