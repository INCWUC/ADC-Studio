///|
fn bank_style(n : Int32) -> @r.Props {
  attrs().set("--half", (n + 1) / 2).set("--third", (n + 2) / 3)
}

///|
fn branch_name(i : Int32) -> String {
  "D" + (i + 1).to_string()
}

///|
fn top_node(i : Int32) -> String {
  if i == 0 {
    "TOP"
  } else {
    "X" + i.to_string()
  }
}

///|
fn capacitor_side(
  a : @sar.Network,
  index : Int32,
  select : (Int32) -> Unit,
  positive : Bool,
) -> @r.Node {
  let side = if positive { a.p } else { a.m }
  let net = if positive { "P" } else { "N" }
  let wires = FixedArray::makei(a.n, fn(i) {
    let g = a.group[i]
    let bridge = if i > 0 && g != a.group[i - 1] {
      div("sar-bridge", [
        plain("b", compact(side.bridges[g - 1])),
        wrap("i", []),
        txt(top_node(g)),
      ])
    } else {
      @r.empty()
    }
    let label = branch_name(i)
    let caption = top_node(g) + " · " + decimal(side.caps[i]) + " fF"
    let props = cls(if i == index { "sar-cap chosen" } else { "sar-cap" })
      .set("aria-label", net + " 侧 " + label)
      .set("aria-pressed", i == index)
      .set("onClick", fn() { select(i) })
      .set("title", caption)
    h("div", cls("sar-wire").set("key", i), [
      bridge,
      h("button", props, [
        wrap("i", []),
        plain("b", label),
        plain("small", compact(side.caps[i])),
      ]),
    ])
  })
  let dummy = div("sar-cap sar-dummy", [
    wrap("i", []),
    plain("b", "Dummy"),
    plain("small", compact(side.dummy)),
  ])
  let style = if positive { "sar-side side-p" } else { "sar-side side-m" }
  div(style, [plain("span", "V" + net), @r.fragment(wires), dummy])
}

///|
fn capacitor_strip(
  a : @sar.Network,
  index : Int32,
  select : (Int32) -> Unit,
) -> @r.Node {
  let strip = @r.use_size()
  let (overflow, set) = @r.use_state(false)
  let n = a.n
  let mut width = 52.0
  for side in [a.p, a.m] {
    for cap in side.caps {
      width = Double::max(width, 6.35 * compact(cap).length().to_double() + 6.0)
    }
    width = Double::max(
      width,
      6.35 * compact(side.dummy).length().to_double() + 6.0,
    )
  }
  fn center(i : Int32) -> Unit {
    strip.node.current.center_button(".side-p button", i)
  }
  @r.layout_on(
    [
      @r.dep(strip.size.width),
      @r.dep(index),
      @r.dep(width),
      @r.dep(n),
      @r.dep(a.c.sections),
    ],
    fn() {
      let clipped = strip.node.current.clipped()
      set(clipped)
      if clipped {
        center(index)
      }
    },
  )
  let locator = if overflow {
    let p = cls("array-locator")
      .set("style", bank_style(n))
      .set("role", "group")
      .set("aria-label", "定位电容")
    h(
      "div",
      p,
      FixedArray::makei(n, fn(i) {
        let label = branch_name(i)
        let attrs = attrs()
          .set("key", i)
          .set("aria-label", "定位到 " + label)
          .set("aria-pressed", i == index)
          .set("onClick", fn() {
            select(i)
            center(i)
          })
        h("button", attrs, [txt(label)])
      }),
    )
  } else {
    @r.empty()
  }
  let bank = cls("sar-network").set(
    "style",
    attrs().set("--cap-min", decimal(width) + "px"),
  )
  let scroll = cls("sar-scroll")
    .set("tabIndex", 0)
    .set("ref", strip.node)
    .set("aria-label", "全差分电容阵列")
  @r.fragment([
    locator,
    h("div", scroll, [
      h("div", bank, [
        capacitor_side(a, index, select, true),
        capacitor_side(a, index, select, false),
      ]),
    ]),
  ])
}

///|
fn sar_cap_controls(c : @sar.Config, patch : (@r.Props) -> Unit) -> @r.Node {
  let select = dropdown(
    "差分拓扑",
    [
      ("1", "单段全差分"),
      ("2", "两段 · 单桥接"),
      ("3", "三段 · 双桥接"),
    ],
    c.sections.to_string(),
    fn(s) { patch(attrs().set("sections", numeric_value(s).to_int())) },
  )
  fn field(
    label : String,
    key : String,
    value : Double,
    min : Double,
    max : Double,
    unit : String,
  ) -> @r.Node {
    setting(
      label,
      value,
      fn(x) { patch(attrs().set(key, x)) },
      unit~,
      min~,
      max~,
    )
  }
  panel_view(
    "阵列结构",
    [
      select,
      field("单位电容 Cu", "cu", c.cu, 0.01, 10000, "fF"),
      field("Dummy", "dummy", c.dummy, 0.001, 10000, "Cu"),
      field("顶板寄生", "top", c.top, 0, 100000, "fF"),
      if c.sections > 1 {
        field(
          "每个桥节点寄生",
          "bridgePar",
          c.bridgePar,
          0,
          100000,
          "fF",
        )
      } else {
        @r.empty()
      },
      field("底板寄生比", "bottom", c.bottom, 0, 100, "%"),
      field("电容密度", "density", c.density, 0.01, 10000, "fF/µm²"),
      field("单位失配 σ", "sigma", c.sigma, 0, 30, "%"),
      setting(
        "失配种子",
        c.seed.to_double(),
        fn(x) { patch(attrs().set("seed", x.to_int())) },
        min=1,
        max=1.0e8,
        step="1",
      ),
      h("a", cls("button primary").set("href", "#yield"), [
        txt("检查失配良率 "),
        glyph("ArrowRight"),
      ]),
    ],
    mark="Layers",
    extra="lab-controls",
  )
}

///|
fn sar_weights_csv(a : @sar.Network) -> FixedArray[FixedArray[@report.Cell]] {
  FixedArray::makei(a.n + 1, fn(i) {
    if i == 0 {
      return [
        Text("stage"),
        Text("node"),
        Text("nominal_LSB"),
        Text("P_fF"),
        Text("N_fF"),
        Text("real_LSB"),
        Text("trim_pct"),
      ]
    }
    let j = i - 1
    [
      Numeric(i.to_double()),
      Numeric(a.group[j].to_double()),
      Numeric(a.c.weights[j]),
      Numeric(a.p.caps[j]),
      Numeric(a.m.caps[j]),
      Numeric(a.actual[j]),
      Numeric(a.c.trim[j]),
    ]
  })
}

///|
fn transfer_panel(
  a : @sar.Network,
  r : @sar.Transfer,
  index : Int32,
  pick : (Int32) -> Unit,
  plot : String,
  choose : (String) -> Unit,
) -> @r.Node {
  let download = csv_action("位权表", "SAR_weights.csv", fn() {
    sar_weights_csv(a)
  })
  let tabs = segments(
    [("weights", "位权偏差"), ("dnl", "DNL"), ("inl", "INL")],
    plot,
    choose,
  )
  let mark = r.reversals.to_string()
  let figure = if plot == "inl" && r.reversals > 0 {
    div("hint warning", [
      txt(
        "检测到 " +
        mark +
        " 次码序回退，无法定义单值转换点 INL。",
      ),
    ])
  } else if plot == "weights" {
    let delta = FixedArray::makei(a.n, fn(i) { a.actual[i] - a.c.weights[i] })
    graph(
      [line_data("实际 − 标称", delta)],
      "比较拍次",
      "LSB",
      x0=1,
      x1=a.n.to_double(),
      bars=true,
      integerTicks=true,
      selected=index,
      onSelect=pick,
    )
  } else {
    let values = if plot == "dnl" { r.dnl } else { r.inl }
    graph(
      [line_data(plot.to_upper(), values)],
      "输出码",
      "LSB",
      x1=((1 << a.c.bits) - 1).to_double(),
      bars=plot == "dnl",
      integerTicks=true,
    )
  }
  let detail = "按确定性判决树积分，含首尾码。失码 " +
    r.missing.to_string() +
    " 个 · 回退 " +
    mark +
    " 次。若有回退，DNL 图只表示等效占用宽度偏差。"
  panel_view(
    "位权与静态线性度",
    [tabs, figure, note(detail)],
    mark="Activity",
    action=download,
  )
}

///|
#export_name("sarArray")
pub fn sar_array(
  a : @sar.Network,
  patch : (@r.Props) -> Unit,
  download : () -> Unit,
) -> @r.Node {
  let (index, pick) = @r.use_state(0)
  let (plot, choose) = @r.use_state("weights")
  let c = a.c
  let k = Int32::min(index, a.n - 1)
  let branch = branch_name(k)
  let strip = capacitor_strip(a, k, pick)
  let r = @r.memo(a, fn() {
    @sar.transfer(a, { weights: c.weights, bias: 0, }).unwrap()
  })
  let summary = stats([
    reading(
      "双侧总电容",
      compact((a.p.total + a.m.total) / 1000.0, digits=4),
      unit="pF",
    ),
    reading("电容面积估算", compact(a.area, digits=1), unit="µm²"),
    reading("DNL 峰值", quantity(r.dPeak, digits=3), unit="LSB"),
    reading("INL 峰值", quantity(r.iPeak, digits=3), unit="LSB"),
  ])
  let values = div("code-read", [
    plain("b", branch + " · " + top_node(a.group[k])),
    plain("span", "P " + compact(a.p.caps[k], digits=4) + " fF"),
    plain("span", "N " + compact(a.m.caps[k], digits=4) + " fF"),
    plain("span", "实际 " + compact(a.actual[k], digits=5) + " LSB"),
    plain(
      "span",
      "偏差 " + compact(a.actual[k] - c.weights[k], digits=5) + " LSB",
    ),
  ])
  fn trim(value : Double) -> Unit {
    patch(attrs().set("trim", adjust(c.trim, k, value)))
  }
  fn weight(value : Double) -> Unit {
    let weights = adjust(c.weights, k, value)
    let correction : @sar.Coefficients = { weights, bias: 0, }
    patch(attrs().set("weights", weights).set("correction", correction))
  }
  let inputs = div("sar-fields", [
    setting(
      branch + " 系统偏差",
      c.trim[k],
      trim,
      min=-90,
      max=100,
      unit="%",
    ),
    setting(
      branch + " 标称位权",
      c.weights[k],
      weight,
      min=0.001,
      max=(1 << c.bits).to_double(),
      unit="LSB",
    ),
  ])
  let help = note(
    "点击任一电容编辑同一拍的 P/N 支路，图中数值单位为 fF。顶板寄生进入节点矩阵，底板寄生计入参考端口电荷。面积仅按标称工艺密度估算。",
  )
  let net = toolbar_action("plain", "Download", "Spectre 网表", download)
  let bank = panel_view(
    "全差分电容阵列",
    [strip, values, inputs, help],
    mark="CircuitBoard",
    action=net,
    extra="array-panel",
  )
  div("tool-layout", [
    div("tool-main", [
      summary,
      bank,
      transfer_panel(a, r, k, pick, plot, choose),
    ]),
    div("tool-controls", [sar_cap_controls(c, patch)]),
  ])
}
