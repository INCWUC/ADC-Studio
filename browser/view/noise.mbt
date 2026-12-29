///|
priv struct NoisePlan {
  enob : Double
  vpp : Double
  bw : Double
  osr : Double
  temp : Double
  fin : Double
  sarBits : Double
  share : Double
}

///|
fn noise_targets() -> NoisePlan {
  {
    enob: 14,
    vpp: 1,
    bw: 100,
    osr: 16,
    temp: 27,
    fin: 75,
    sarBits: 10,
    share: 45,
  }
}

///|
fn noise_weights() -> FixedArray[Double] {
  [30, 20, 25, 15, 10]
}

///|
fn settling_time(seconds : Double) -> String {
  if seconds >= 1.0e-3 {
    @format.short(seconds * 1.0e3, 3) + " ms"
  } else if seconds >= 1.0e-6 {
    @format.short(seconds * 1.0e6, 3) + " µs"
  } else if seconds >= 1.0e-9 {
    @format.short(seconds * 1.0e9, 3) + " ns"
  } else if seconds >= 1.0e-12 {
    @format.short(seconds * 1.0e12, 3) + " ps"
  } else {
    @format.short(seconds * 1.0e15, 4) + " fs"
  }
}

///|
fn soft_card(title : String, detail : String) -> @r.Node {
  div("soft-card", [plain("label", title), plain("strong", detail)])
}

///|
fn timing_budget(
  p : NoisePlan,
  set : (NoisePlan) -> Unit,
  fs : Double,
) -> @r.Node {
  let t = @design.settling(fs, p.sarBits, p.share / 100.0)
  let download = csv_action("导出时序", "settling.csv", fn() {
    [
      [
        Text("fs_Hz"),
        Text("SAR_bits"),
        Text("total_settling_pct"),
        Text("settling_per_bit_s"),
        Text("max_tau_s"),
        Text("min_bandwidth_Hz"),
      ],
      [
        Numeric(fs),
        Numeric(p.sarBits),
        Numeric(p.share),
        Numeric(t.duration),
        Numeric(t.tauMax),
        Numeric(t.bandwidth),
      ],
    ]
  })
  let note = "按 " +
    @format.hz(fs, 3) +
    " 采样，将一个转换周期的 " +
    @format.decimal(p.share) +
    "% 平均分配给 " +
    @format.decimal(p.sarBits) +
    " 次 DAC 建立。按满量程阶跃、一阶响应和 0.5 LSB 误差估算，未计入压摆限制与多极点效应。"
  panel_view(
    "SAR 建立时间",
    [
      div("settling-inputs", [
        range_field("SAR 量化位数", 4, 18, 1, p.sarBits, "bit", fn(
          sarBits,
        ) {
          set({ ..p, sarBits, })
        }),
        range_field("DAC 建立时间占比", 5, 95, 1, p.share, "%", fn(
          share,
        ) {
          set({ ..p, share, })
        }),
      ]),
      div("settling-results", [
        soft_card("每位可用时间", settling_time(t.duration)),
        soft_card("时间常数上限", settling_time(t.tauMax)),
        soft_card("闭环带宽下限", @format.hz(t.bandwidth, 3)),
      ]),
      h("p", cls("small-note"), [txt(note)]),
    ],
    mark="Timer",
    action=download,
  )
}

///|
fn allocations(
  weights : FixedArray[Double],
  update : (FixedArray[Double]) -> Unit,
  a : @design.Allocation,
) -> @r.Node {
  let names = [
    "采样开关", "比较器", "量化噪声", "放大器", "参考电压",
  ]
  let download = csv_action("导出预算", "noise_budget.csv", fn() {
    FixedArray::makei(names.length() + 1, fn(i) {
      if i == 0 {
        [Text("Source"), Text("power_pct"), Text("input_referred_uVrms")]
      } else {
        [
          Text(names[i - 1]),
          Numeric(a.shares[i - 1] * 100.0),
          Numeric(a.amplitude[i - 1] * 1.0e6),
        ]
      }
    })
  })
  let sliders = FixedArray::makei(weights.length(), fn(i) {
    let color = series_color(i)
    let width = @format.decimal((weights[i] - 1.0) / 0.99) + "%"
    let gradient = "linear-gradient(to right, " +
      color +
      " " +
      width +
      ", var(--edge) " +
      width +
      ")"
    let slider = attrs()
      .set("type", "range")
      .set("aria-label", names[i])
      .set("min", 1)
      .set("max", 100)
      .set("value", weights[i])
      .set("style", attrs().set("--handle", color).set("background", gradient))
      .set("onChange", fn(e : @r.Event) {
        update(adjust(weights, i, numeric_value(e.value())))
      })
    h("div", attrs().set("key", i), [
      wrap("span", [
        h("i", attrs().set("style", attrs().set("background", color)), []),
        txt(names[i]),
      ]),
      h("input", slider, []),
      plain("b", @format.metric(a.shares[i] * 100.0, 1) + "%"),
      plain("strong", @format.short(a.amplitude[i] * 1.0e6, 4) + " µV"),
    ])
  })
  panel_view(
    "带内噪声功率分配",
    [
      weight_bars(a.shares),
      div("allocation", sliders),
      h("p", cls("small-note"), [
        txt(
          "滑块为相对权重。功率份额自动归一到 100%，各项电压为输入等效 RMS。",
        ),
      ]),
    ],
    mark="Gauge",
    action=download,
  )
}

///|
#export_name("budgetPage")
pub fn budget_page() -> @r.Node {
  let (p, set) = tool("budget", noise_targets())
  let (weights, distribute) = tool("weights", noise_weights())
  let b = @design.budget(
    p.enob,
    p.vpp,
    p.bw * 1.0e3,
    p.osr,
    p.temp,
    p.fin * 1.0e3,
  )
  guard @design.allocate(b, p.osr, weights) is Some(a) else {
    return txt("请检查噪声权重。")
  }
  let summary = stats([
    reading("目标 SNDR", @format.metric(b.target, 2), unit="dB"),
    reading("总误差上限", @format.short(b.e * 1.0e6, 4), unit="µV rms"),
    reading("所需采样率", @format.hz(b.fs, 3)),
    reading("采样电容下限", @format.short(a.capacitor_pf, 5), unit="pF"),
  ])
  let notes = panel_view(
    "预算假设",
    [
      div("card-text", [
        plain(
          "p", "采用满量程正弦和相互独立的噪声源，假设失真可忽略。总预算为 Vpp / (2√2) × 10^(−SNDR/20)。若要预留失真裕度，请提高目标位数。",
        ),
        wrap("p", [
          txt(
            "单端、未经整形的白采样噪声按 kT/(C × OSR) 估算。比较器带内预算为 ",
          ),
          plain("b", @format.short(a.amplitude[1] * 1.0e6, 4) + " µV rms"),
          txt(
            "，需结合实际注入点传递函数才能反推比较器本身的输入噪声。",
          ),
        ]),
        wrap("p", [
          txt("若全部误差只由采样抖动引起，RMS 上限约 "),
          plain("b", @format.short(b.jitter * 1.0e12, 5) + " ps"),
          txt("。这是独立的上限估算。"),
        ]),
      ]),
    ],
    mark="Info",
  )
  let controls = panel_view(
    "目标规格",
    [
      range_field("目标 ENOB", 5, 22, 0.5, p.enob, "bit", fn(enob) {
        set({ ..p, enob, })
      }),
      setting(
        "差分或单端满量程",
        p.vpp,
        fn(vpp) { set({ ..p, vpp, }) },
        unit="Vpp",
        min=0.001,
        max=20,
      ),
      setting(
        "信号带宽",
        p.bw,
        fn(bw) { set({ ..p, bw, }) },
        unit="kHz",
        min=0.00001,
        max=1.0e8,
      ),
      setting(
        "过采样率 OSR",
        p.osr,
        fn(osr) { set({ ..p, osr, }) },
        unit="×",
        min=1,
        max=4096,
      ),
      setting(
        "温度",
        p.temp,
        fn(temp) { set({ ..p, temp, }) },
        unit="°C",
        min=-273,
        max=500,
      ),
      setting(
        "抖动测试输入",
        p.fin,
        fn(fin) { set({ ..p, fin, }) },
        unit="kHz",
        min=0.000001,
        max=1.0e8,
      ),
    ],
    reset=fn() {
      set(noise_targets())
      distribute(noise_weights())
    },
  )
  div("tool-layout", [
    div("tool-main", [
      summary,
      allocations(weights, distribute, a),
      timing_budget(p, set, b.fs),
      notes,
    ]),
    div("tool-controls", [controls]),
  ])
}
