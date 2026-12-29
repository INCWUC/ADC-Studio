///|
fn power_conditions() -> @design.PowerPlan {
  { fs: 10, supply: 1.2, bits: 10, staticUA: 7, osr: 1, sndr: 58, }
}

///|
fn event_energies() -> FixedArray[Double] {
  [1.3, 0.12, 0.17, 0.8]
}

///|
#export_name("powerPage")
pub fn power_page() -> @r.Node {
  let (p, set) = tool("power", power_conditions())
  let (energy, update) = tool("power-energy", event_energies())
  let names = [
    "CDAC 切换", "比较器", "SAR 逻辑", "时钟与参考", "静态偏置",
  ]
  guard @design.power(p, energy) is Some(b) else {
    return txt("请检查功耗参数。")
  }
  let u = b.microwatts
  let f = b.performance
  let valid = b.total > 0.0
  let kpis = stats([
    reading("总功耗", @format.short(b.total, 4), unit="µW"),
    reading("每次转换能量", @format.short(b.per_sample, 4), unit="pJ"),
    reading(
      "Walden",
      if valid {
        @format.short(f.walden, 4)
      } else {
        "—"
      },
      unit="fJ/step",
    ),
    reading(
      "Schreier",
      if valid {
        @format.metric(f.schreier, 2)
      } else {
        "—"
      },
      unit="dB",
    ),
  ])
  let download = csv_action("功耗表", "power.csv", fn() {
    FixedArray::makei(names.length() + 1, fn(i) {
      if i == 0 {
        [Text("Module"), Text("uW")]
      } else {
        [Text(names[i - 1]), Numeric(u[i - 1])]
      }
    })
  })
  let columns : FixedArray[@r.Node] = [
    plain("th", "模块"),
    wrap("th", [txt("每次转换"), plain("span", "的事件数")]),
    plain("th", "功耗 (µW)"),
    plain("th", "占比"),
  ]
  let rows = FixedArray::makei(names.length(), fn(i) {
    let swatch = h(
      "i",
      cls("color-dot").set("style", attrs().set("background", series_color(i))),
      [],
    )
    let percent = if valid {
      @format.metric(u[i] / b.total * 100.0, 1) + "%"
    } else {
      "—"
    }
    h("tr", attrs().set("key", names[i]), [
      wrap("td", [swatch, txt(names[i])]),
      cell_text(
        if b.events[i] == 0 {
          "持续"
        } else {
          b.events[i].to_string()
        },
      ),
      cell_text(@format.short(u[i], 5)),
      cell_text(percent),
    ])
  })
  let chart = panel_view(
    "模块功耗",
    [
      weight_bars(u),
      div("scroll-table tabular numeric module-power", [
        table_body(columns, rows),
      ]),
    ],
    mark="Zap",
    action=download,
  )
  let inputs = FixedArray::makei(energy.length(), fn(i) {
    let title = names[i] +
      (if i == 1 || i == 2 { " / bit" } else { " / 转换" })
    input_group(
      title,
      number_input(
        names[i],
        energy[i],
        fn(x) { update(adjust(energy, i, x)) },
        min=0,
        max=1.0e6,
        unit="pJ",
      ),
    )
  })
  let note = h(
    "p",
    cls("card-text").set("style", attrs().set("marginTop", 17)),
    [
      txt(
        "动态功耗按事件能量 × 每次转换事件数 × 采样率求和，静态功耗为 VDD × 电流。默认值仅为示例。FoM 使用有效采样率 Fs / OSR，SNDR 独立指定。",
      ),
    ],
  )
  let module_energy = panel_view("事件能量", [
    div("inline-inputs", inputs),
    note,
  ])
  let controls = panel_view(
    "工作条件",
    [
      range_field("SAR 位数", 3, 20, 1, p.bits.to_double(), "bit", fn(v) {
        set({ ..p, bits: v.to_int(), })
      }),
      setting(
        "采样频率",
        p.fs,
        fn(fs) { set({ ..p, fs, }) },
        unit="MHz",
        min=1.0e-6,
        max=1.0e6,
      ),
      setting(
        "供电电压",
        p.supply,
        fn(supply) { set({ ..p, supply, }) },
        unit="V",
        min=0.001,
        max=1.0e6,
      ),
      setting(
        "静态电流",
        p.staticUA,
        fn(staticUA) { set({ ..p, staticUA, }) },
        unit="µA",
        min=0,
        max=1.0e6,
      ),
      setting(
        "过采样率",
        p.osr,
        fn(osr) { set({ ..p, osr, }) },
        unit="×",
        min=1,
        max=1.0e6,
      ),
      setting(
        "SNDR",
        p.sndr,
        fn(sndr) { set({ ..p, sndr, }) },
        unit="dB",
        min=0,
        max=200,
      ),
    ],
    reset=fn() {
      set(power_conditions())
      update(event_energies())
    },
  )
  div("tool-layout", [
    div("tool-main", [kpis, chart, module_energy]),
    div("tool-controls", [controls]),
  ])
}
