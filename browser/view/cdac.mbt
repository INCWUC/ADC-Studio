///|
fn cap_defaults() -> @design.ArrayPlan {
  {
    bits: 8,
    cu: 2,
    sigma: 0.5,
    parasitic: 0,
    seed: 11,
    label: "B3",
    percent: 0,
    t: "binary",
  }
}

///|
#external
type Stream

///|
pub(all) struct DynamicCheck {
  sndr : Double
  sfdr : Double
  enob : Double
  source : Stream
}

///|
priv struct LayoutOptions {
  bits : Int32
}

///|
fn layout_grid(options : LayoutOptions) -> @r.Node {
  let bits = options.bits
  let (focus, pick) = @r.use_state("")
  @r.sync(bits, fn() { pick("") })
  let grid = @r.memo(bits, fn() { @design.centroid(bits).unwrap() })
  let rows = grid.rows
  let cols = grid.cols
  let export_layout = csv_action("导出坐标", "cdac_layout.csv", fn() {
    FixedArray::makei(grid.grid.length() + 1, fn(i) {
      if i == 0 {
        [Text("row"), Text("column"), Text("group"), Text("unit_ratio")]
      } else {
        let k = i - 1
        [
          Numeric((k / cols).to_double()),
          Numeric((k % cols).to_double()),
          Text(grid.grid[k]),
          Numeric(0.5),
        ]
      }
    })
  })
  let buttons = FixedArray::makei(bits + 1, fn(i) {
    let name = if i == bits { "D" } else { "B" + i.to_string() }
    let p = cls(if focus == name { "active" } else { "" })
      .set("key", name)
      .set("onClick", fn() { pick(if focus == name { "" } else { name }) })
    h("button", p, [txt(name)])
  })
  let nodes = FixedArray::makei(grid.grid.length(), fn(i) {
    let name = grid.grid[i]
    let color = if name == "D" {
      "#c1cbd6"
    } else {
      series_color(numeric_value(name[1:].to_owned()).to_int())
    }
    let transform = "translate(" +
      (i % cols * 20).to_string() +
      " " +
      (i / cols * 20).to_string() +
      ")"
    let opacity = if focus == "" || focus == name { 1.0 } else { 0.12 }
    let p = attrs()
      .set("key", i)
      .set("opacity", opacity)
      .set("transform", transform)
    let cell = h(
      "rect",
      attrs().set("width", 19).set("height", 19).set("rx", 2).set("fill", color),
      [],
    )
    let text = if cols < 48 {
      h(
        "text",
        attrs()
        .set("fill", "white")
        .set("x", 9.5)
        .set("y", 12)
        .set("textAnchor", "middle")
        .set("fontSize", 7),
        [txt(name)],
      )
    } else {
      @r.empty()
    }
    h("g", p, [cell, text])
  })
  let box = "0 0 " + (cols * 20).to_string() + " " + (rows * 20).to_string()
  let svg = cls("layout-svg")
    .set("role", "img")
    .set("aria-label", "二进制阵列半单位共心排列")
    .set("viewBox", box)
  @r.fragment([
    div("inline-actions", [
      div("small-note", [
        txt(
          rows.to_string() +
          " × " +
          cols.to_string() +
          " 半单位阵列 · 每格 Cu / 2",
        ),
      ]),
      export_layout,
    ]),
    div("layout-keys", buttons),
    h("svg", svg, nodes),
    h("p", cls("small-note"), [
      txt(
        "每个名义单位拆为一对中心对称的半单位，D 为补偿电容。点击位号高亮该组。该图只给出位置候选，尚未考虑布线、外圈 dummy、寄生或工艺规则。",
      ),
    ]),
  ])
}

///|
fn cap_symbol() -> @r.Node {
  let shape = attrs()
    .set("viewBox", "0 0 44 70")
    .set("fill", "none")
    .set("stroke", "currentColor")
    .set("strokeWidth", 2)
  h("svg", shape, [
    svg_path("M22 0V30M7 30H37M7 37H37M22 37V66", attrs()),
    h(
      "circle",
      attrs().set("cx", 22).set("cy", 2).set("r", 2).set("fill", "currentColor"),
      [],
    ),
    h(
      "circle",
      attrs().set("cx", 22).set("cy", 66).set("r", 3).set("fill", "white"),
      [],
    ),
  ])
}

///|
fn branch_panel(
  p : @design.ArrayPlan,
  a : @design.Capacitors,
  net : @netlist.Subcircuit,
  choose : (String) -> Unit,
) -> @r.Node {
  let branches = FixedArray::makei(net.parts.length(), fn(i) {
    let part = net.parts[net.parts.length() - 1 - i]
    let label = part.label
    let title = "调整 " +
      label +
      " · " +
      @format.short(part.capacitance, 5) +
      " fF"
    let props = cls("cap cap-" + part.node)
      .set("key", label)
      .set("type", "button")
      .set("onClick", fn() { choose(label) })
      .set("aria-pressed", p.label == label)
      .set("title", title)
    h("button", props, [
      cap_symbol(),
      plain("b", label),
      plain("small", @format.short(part.capacitance, 2)),
    ])
  })
  let rail = cls("cap-net").set(
    "style",
    attrs().set("minWidth", branches.length() * 55),
  )
  let note = "电容单位 fF · 端点归一化，示意图仅展示权重。补偿电容 " +
    @format.metric(a.dmy, 3) +
    " fF。"
  let bridge = if a.bridge > 0.0 {
    "绿色为低位子阵列，两侧通过 " +
    @format.metric(a.bridge, 3) +
    " fF 的桥接电容相连。"
  } else {
    ""
  }
  let thermometer = if p.t == "thermo" {
    "T 表示温度计码支路。"
  } else {
    ""
  }
  let export_net = toolbar_action("plain", "Download", "Spectre 网表", fn() {
    @r.save_text("adc_cdac.scs", net.net, "text/plain;charset=utf-8")
  })
  panel_view(
    "电容权重",
    [
      div("cap-scroll", [h("div", rail, branches)]),
      h("p", cls("small-note"), [txt(note + bridge + thermometer)]),
    ],
    mark="CircuitBoard",
    action=export_net,
  )
}

///|
fn cdac_inputs(
  p : @design.ArrayPlan,
  set : (@design.ArrayPlan) -> Unit,
  parts : FixedArray[@netlist.Branch],
  choose : (String) -> Unit,
  run : () -> Unit,
) -> @r.Node {
  let topology = choice(
    [
      { value: "binary", label: "二进制加权", },
      { value: "split", label: "桥接分裂阵列", },
      { value: "thermo", label: "高位温度计分段", },
    ],
    p.t,
    "阵列结构",
    fn(t) { set({ ..p, t, label: "B0", percent: 0, }) },
    false,
  )
  let options : FixedArray[OptionItem] = FixedArray::makei(parts.length(), fn(
    i,
  ) {
    let name = parts[i].label
    { value: name, label: name, }
  })
  let inputs = panel_view(
    "阵列参数",
    [
      input_group("结构", topology),
      range_field("分辨率", 4, 12, 1, p.bits.to_double(), "bit", fn(x) {
        set({ ..p, bits: x.to_int(), label: "B0", percent: 0, })
      }),
      input_group(
        "单位电容 Cu",
        number_input(
          "单位电容",
          p.cu,
          fn(cu) { set({ ..p, cu, }) },
          unit="fF",
          min=0.01,
          max=1.0e5,
        ),
      ),
      range_field("单位失配 σ", 0, 5, 0.05, p.sigma, "%", fn(sigma) {
        set({ ..p, sigma, })
      }),
      input_group(
        "各顶板寄生",
        number_input(
          "顶板寄生",
          p.parasitic,
          fn(parasitic) { set({ ..p, parasitic, }) },
          unit="fF",
          min=0,
          max=1.0e6,
        ),
      ),
      setting(
        "随机种子",
        p.seed.to_double(),
        fn(x) { set({ ..p, seed: x.to_int(), }) },
        min=1,
        max=1.0e6,
        step="1",
      ),
      input_group(
        "指定支路",
        choice(options, p.label, "指定支路", choose, false),
      ),
      range_field(p.label + " 额外偏差", -10, 10, 0.05, p.percent, "%", fn(
        percent,
      ) {
        set({ ..p, percent, })
      }),
      toolbar_action(
        "button full-btn primary", "Play", "运行 64 次 Monte Carlo", run,
      ),
      h("p", cls("small-note"), [
        txt(
          "采用独立高斯失配模型，支路误差标准差随单位电容数的平方根增长。输出为静态 DAC 误差，不含开关、建立或动态参考噪声。",
        ),
      ]),
    ],
    reset=fn() { set(cap_defaults()) },
  )
  div("tool-controls", [inputs])
}

///|
fn mismatch_panel(m : @design.Mismatch) -> @r.Node {
  let count = m.inl.length()
  let download = csv_action("结果", "mismatch.csv", fn() {
    FixedArray::makei(count + 1, fn(i) {
      if i == 0 {
        [Text("seed"), Text("peakINL"), Text("peakDNL")]
      } else {
        [
          Numeric((m.p.seed + i - 1).to_double()),
          Numeric(m.inl[i - 1]),
          Numeric(m.dnl[i - 1]),
        ]
      }
    })
  })
  panel_view(
    count.to_string() + " 次失配实验",
    [
      graph(
        [line_data("INL", m.inl), line_data("DNL", m.dnl)],
        "试验序号",
        "绝对峰值 (LSB)",
        x0=1,
        x1=count.to_double(),
        points=true,
      ),
    ],
    action=download,
  )
}

///|
fn cdac_metrics(d : DynamicCheck, publish : (Stream) -> Unit) -> @r.Node {
  let send = h(
    "button",
    cls("plain").set("onClick", fn() { publish(d.source) }),
    [txt("送入频谱分析"), glyph("ArrowRight")],
  )
  panel_view(
    "单音逐次转换",
    [
      div("inline-actions cdac-metrics", [
        wrap("span", [
          txt("SNDR "),
          plain("b", @format.metric(d.sndr, 2) + " dB"),
        ]),
        wrap("span", [
          txt("SFDR "),
          plain("b", @format.metric(d.sfdr, 2) + " dBc"),
        ]),
        wrap("span", [
          txt("ENOB "),
          plain("b", @format.metric(d.enob, 2) + " bit"),
        ]),
      ]),
      h("p", cls("small-note"), [
        txt(
          "用当前失配后的电容权重进行逐位试探。采样率 10 MHz，正弦峰值 0.96 FS，8,192 点相干采样。仅评估静态 DAC 误差与量化误差。",
        ),
      ]),
    ],
    action=send,
  )
}

///|
fn cdac_static(
  a : @design.Capacitors,
  tab : String,
  change : (String) -> Unit,
) -> @r.Node {
  let tabs = ["INL", "DNL", "transfer"]
  let buttons = FixedArray::makei(3, fn(i) {
    let key = tabs[i]
    let label = txt(if i == 2 { "传输曲线" } else { key })
    let button : SegmentItem = { key, label, selected: key == tab, }
    button
  })
  let axis = if tab == "transfer" { "归一化输出" } else { "误差 (LSB)" }
  let label = if tab == "transfer" { "输出 / Vref" } else { tab }
  let values = match tab {
    "INL" => a.inl
    "DNL" => a.dnl
    _ => a.transfer
  }
  panel_view(
    "静态特性",
    [graph([line_data(label, values)], "输入码", axis, bars=tab == "DNL")],
    action=segmented(buttons, fn(i) { change(tabs[i]) }, false),
  )
}

///|
#export_name("cdacPage")
pub fn cdac_page(
  analyze : (FixedArray[Double], Int32) -> DynamicCheck,
  publish : (Stream) -> Unit,
) -> @r.Node {
  let (p, set) = tool("cdac", cap_defaults())
  let (tab, view) = tool("cdac-tab", "INL")
  let a = @r.memo(p, fn() { p.build().unwrap() })
  let net = @r.memo(a, fn() {
    @netlist.cdac(a, p.parasitic, @format.precision, @format.decimal)
  })
  let dynamic = @r.memo(a, fn() { analyze(a.transfer, p.bits) })
  let (layout, place) = @r.use_state(false)
  let blank : @design.Mismatch? = None
  let (mc, runs) = @r.use_state(blank)
  fn choose(label : String) -> Unit {
    if p.label != label {
      set({ ..p, label, percent: 0.0, })
    }
  }
  let stat = stats([
    reading("物理电容总和", @format.short(a.sum / 1000.0, 4), unit="pF"),
    reading("顶板等效电容", @format.short(a.total / 1000.0, 4), unit="pF"),
    reading(
      "峰值 INL",
      @format.short(@design.absolute_peak(a.inl), 4),
      unit="LSB",
    ),
    reading(
      "峰值 DNL",
      @format.short(@design.absolute_peak(a.dnl), 4),
      unit="LSB",
    ),
  ])
  let candidate = if p.t == "binary" {
    let title = if layout { "收起阵列" } else { "生成排布" }
    let content = if layout {
      @r.render(layout_grid, { bits: p.bits, })
    } else {
      h("p", cls("small-note"), [
        txt(
          "根据名义二进制位权生成中心对称的半单位矩阵，可查看分组并导出坐标。",
        ),
      ])
    }
    panel_view(
      "共心排布候选",
      [content],
      action=toolbar_action("button sm", "", title, fn() { place(!layout) }),
    )
  } else {
    @r.empty()
  }
  let results = match mc {
    Some(last) if @r.same(last.p, p) => mismatch_panel(last)
    _ => @r.empty()
  }
  div("tool-layout", [
    div("tool-main", [
      stat,
      branch_panel(p, a, net, choose),
      cdac_metrics(dynamic, publish),
      cdac_static(a, tab, view),
      candidate,
      results,
    ]),
    cdac_inputs(p, set, net.parts, choose, fn() {
      runs(@design.mismatch(p, 64))
    }),
  ])
}
