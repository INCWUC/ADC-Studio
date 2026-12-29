///|
pub(all) struct SwitchPage {
  a : @sar.Network
  patch : (@r.Props) -> Unit
  labels : FixedArray[OptionItem]
  actions : FixedArray[OptionItem]
  alignment : (FixedArray[@sar.SwitchStep]) -> @r.Node
}

///|
extern "js" fn config_key(c : @sar.Config) -> String =
  #| config => JSON.stringify(config)

///|
fn switch_controls(io : SwitchPage) -> @r.Node {
  let c = io.a.c
  let strategy = choice(
    io.labels,
    c.strategy,
    "开关策略",
    fn(s) { (io.patch)(attrs().set("strategy", s)) },
    false,
  )
  let input = setting(
    "输入电平",
    @format.significant(c.input * c.vref, 10),
    fn(v) { (io.patch)(attrs().set("input", v / c.vref)) },
    unit="V",
    min=0,
    max=c.vref,
  )
  let custom = if c.strategy == "custom" {
    let fields = FixedArray::makei(c.pattern.length() - 1, fn(i) {
      let name = branch_name(i)
      let control = choice(
        io.actions,
        c.pattern[i],
        name + " 动作",
        fn(action) {
          let next = c.pattern.copy()
          next[i] = action
          (io.patch)(attrs().set("pattern", next))
        },
        false,
      )
      input_group(name + " 后", control)
    })
    @r.fragment([
      @r.fragment(fields),
      note(
        "每拍选一组动作，判决为 0 时交换两侧。末拍只比较。",
      ),
    ])
  } else {
    @r.empty()
  }
  let link = h("a", cls("button sm").set("href", "#redundancy"), [
    txt("查看冗余与时序"),
    glyph("ArrowRight"),
  ])
  panel_view(
    "切换方案",
    [
      input_group("开关策略", strategy),
      input,
      note(
        "归一化单端输入 x = VIN / Vref。传统与 VCM 试探分别以 2x 和 x 为初始差分值，其他方案从 2x − 1 开始，单位为 Vref。不同电平偏置和参考域下的理想模型需结合实际输入范围复核。",
      ),
      custom,
      link,
    ],
    extra="lab-controls",
  )
}

///|
fn switch_snapshot(
  rows : FixedArray[@sar.SwitchStep],
) -> FixedArray[FixedArray[@report.Cell]] {
  let first = [
    "cycle", "Vp_V", "Vn_V", "common_V", "delta_V", "decision", "code", "net_fJ",
    "Q0_fC", "Qmid_fC", "Qref_fC",
  ]
  let data : Array[FixedArray[@report.Cell]] = []
  data.push(
    FixedArray::makei(first.length() + rows.length(), fn(i) {
      Text(
        if i < first.length() {
          first[i]
        } else {
          branch_name(i - first.length()) + "_pn"
        },
      )
    }),
  )
  for i in 0..<rows.length() {
    let r = rows[i]
    let cells : Array[@report.Cell] = [
      Numeric((i + 1).to_double()),
      Numeric(r.vp),
      Numeric(r.vn),
      Numeric(r.cm),
      Numeric(r.diff),
      Numeric(r.decision.to_double()),
      Numeric(r.code.to_double()),
      Numeric(r.energy),
    ]
    for q in r.charge {
      cells.push(Numeric(q))
    }
    for s in r.state {
      cells.push(Text(s))
    }
    data.push(FixedArray::from_array(cells[:]))
  }
  FixedArray::from_array(data[:])
}

///|
fn switch_matrix(rows : FixedArray[@sar.SwitchStep]) -> @r.Node {
  let labels = FixedArray::makei(rows.length() + 2, fn(i) {
    if i == 0 {
      "拍"
    } else if i == 1 {
      "结果"
    } else {
      branch_name(i - 2)
    }
  })
  let lines = FixedArray::makei(rows.length(), fn(i) {
    let values = rows[i].state
    let items = FixedArray::makei(values.length(), fn(j) {
      let mark = cls(if i == j { "is-mark" } else { "" })
      h("td", attrs().set("key", j), [h("span", mark, [txt(values[j])])])
    })
    h("tr", attrs().set("key", i), [
      cell_text((i + 1).to_string()),
      cell_text(rows[i].decision.to_string()),
      @r.fragment(items),
    ])
  })
  let table = h("table", cls("sar-switches"), [
    wrap("thead", [table_row(headers(labels))]),
    wrap("tbody", lines),
  ])
  panel_view(
    "底板开关状态",
    [
      div("scroll-table", [table]),
      note(
        "每格为该拍操作完成后的 P/N 底板。0、M、1 分别代表 GND、Vref/2、Vref。分半支路显示两位。顶板轨迹取比较前一刻。",
      ),
    ],
    mark="Layers",
  )
}

///|
fn energy_csv(
  keys : FixedArray[OptionItem],
  rows : FixedArray[FixedArray[@sar.SwitchResult]],
) -> FixedArray[FixedArray[@report.Cell]] {
  let width = keys.length() * 2 + 1
  FixedArray::makei(rows.length() + 1, fn(i) {
    FixedArray::makei(width, fn(j) {
      if j == 0 {
        return if i == 0 {
          Text("ideal_code")
        } else {
          Numeric((i - 1).to_double())
        }
      }
      let k = (j - 1) / 2
      if i == 0 {
        return Text(
          keys[k].value + (if j % 2 == 1 { "_fJ" } else { "_abs_error" }),
        )
      }
      let sample = rows[i - 1][k]
      Numeric(if j % 2 == 1 { sample.energy } else { sample.error.to_double() })
    })
  })
}

///|
fn energy_table(
  io : SwitchPage,
  cases : FixedArray[@sar.Switching],
  current : Int32,
) -> @r.Node {
  let a = io.a
  let size = 1 << a.c.bits
  // Selecting another strategy or inspecting a different input does not
  // change a sweep covering every code and every strategy.
  let key = config_key({ ..a.c, input: 0, strategy: "", })
  let trials : Trials[FixedArray[@sar.SwitchResult]] = use_trials(key)
  let summary = @r.memo(trials.values, fn() { @sar.energy_stats(trials.values) })
  let total = trials.values.length()
  fn run() -> Unit {
    (trials.start)(size, fn(i) { @sar.energy_trial(a, i).unwrap() })
  }
  let trigger = if trials.busy {
    toolbar_action("button sm", "", "停止扫描", trials.cancel)
  } else {
    toolbar_action("button sm", "", "扫描全码域", run)
  }
  let progress = if trials.busy {
    h("progress", attrs().set("value", total).set("max", size), [])
  } else {
    @r.empty()
  }
  let rows = FixedArray::makei(cases.length(), fn(i) {
    let strategy = io.labels[i]
    let stats = summary[i]
    let button = toolbar_action("plain", "", strategy.label, fn() {
      (io.patch)(attrs().set("strategy", strategy.value))
    })
    let style = cls(if i == current { "read-active" } else { "" }).set("key", i)
    h("tr", style, [
      wrap("td", [button]),
      h("td", attrs().set("data-end", "输出码"), [
        txt(cases[i].code.to_string()),
      ]),
      labeled_cell("单次 fJ", quantity(cases[i].energy, digits=3)),
      labeled_cell("均值 fJ", quantity(stats.mean, digits=3)),
      labeled_cell(
        "最大码差",
        if total > 0 {
          stats.peak.to_string()
        } else {
          "—"
        },
      ),
      labeled_cell(
        "偏差点数",
        if total > 0 {
          stats.count.to_string()
        } else {
          "—"
        },
      ),
    ])
  })
  let columns = headers([
    "策略", "输出码", "单次 fJ", "均值 fJ", "最大码差", "偏差点数",
  ])
  let info = "已覆盖 " +
    ticks_text(total) +
    " / " +
    ticks_text(size) +
    " 个目标码中心。非二进制阵列与首拍直接比较策略未必兼容，比较能耗前请检查输出码差。"
  let download = if total > 0 {
    csv_action("导出能量扫描", "SAR_energy.csv", fn() {
      energy_csv(io.labels, trials.values)
    })
  } else {
    @r.empty()
  }
  panel_view(
    "同阵列策略对比",
    [
      progress,
      div("scroll-table readings pairs", [table_body(columns, rows)]),
      note(info),
      download,
    ],
    mark="GitCompareArrows",
    action=trigger,
  )
}

///|
#export_name("switchPage")
pub fn switch_page(io : SwitchPage) -> @r.Node {
  let a = io.a
  let c = a.c
  let n = a.n
  let (tab, show) = @r.use_state("top")
  let cases = @r.memo(a, fn() {
    FixedArray::makei(io.labels.length(), fn(i) {
      @sar.switching(a, io.labels[i].value, c.input, true)
    })
  })
  let mut current = 0
  for i in 0..<io.labels.length() {
    if io.labels[i].value == c.strategy {
      current = i
      break
    }
  }
  let result = cases[current]
  let rows = result.rows
  let charge = result.q
  let cm = @plot.extent(FixedArray::makei(n, fn(i) { rows[i].cm }))
  let summary = stats([
    reading("输出码", result.code.to_string()),
    reading("净供能", compact(result.energy), unit="fJ"),
    reading("共模峰峰值", compact(1000.0 * (cm.high - cm.low)), unit="mV"),
    reading("Vref 端电荷", compact(charge[2]), unit="fC"),
  ])
  let lines : FixedArray[Series] = if tab == "top" {
    [
      line_data("VP", FixedArray::makei(n, fn(i) { rows[i].vp })),
      line_data("VN", FixedArray::makei(n, fn(i) { rows[i].vn })),
    ]
  } else {
    FixedArray::makei(cases.length(), fn(j) {
      let values = FixedArray::makei(n, fn(i) {
        let r = cases[j].rows[i]
        match tab {
          "cm" => r.cm
          "delta" => r.diff
          _ => r.energy
        }
      })
      line_data(io.labels[j].label, values)
    })
  }
  let axis = if tab == "energy" { "累计净供能 (fJ)" } else { "电压 (V)" }
  let plot = graph(
    lines,
    "判决拍次",
    axis,
    integerTicks=true,
    x0=1,
    x1=n.to_double(),
    points=true,
  )
  let ports = ["GND", "Vcm", "Vref"]
  let q = div(
    "code-read",
    FixedArray::makei(3, fn(i) {
      h("span", attrs().set("key", i), [
        txt(ports[i] + "　" + compact(charge[i], digits=4) + " fC"),
      ])
    }),
  )
  let download = csv_action("逐拍 CSV", "SAR_switches.csv", fn() {
    switch_snapshot(rows)
  })
  let details = panel_view(
    "差分顶板轨迹",
    [
      segments(
        [
          ("top", "顶板"),
          ("cm", "共模"),
          ("delta", "残差"),
          ("energy", "净供能"),
        ],
        tab,
        show,
      ),
      plot,
      q,
      note(
        "由各底板端口的 ΣVΔQ 计算，含回馈，不含采样、预充、复位、驱动和比较器开销。此页采用瞬时充分建立、零失调与各策略的实际判决，不使用冗余区间居中。",
      ),
    ],
    mark="Activity",
    action=download,
  )
  div("tool-layout", [
    div("tool-main", [
      summary,
      details,
      energy_table(io, cases, current),
      switch_matrix(rows),
      (io.alignment)(rows),
    ]),
    div("tool-controls", [switch_controls(io)]),
  ])
}
