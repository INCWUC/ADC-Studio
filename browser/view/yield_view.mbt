///|
fn trial_icon() -> @r.Node {
  let heights = [9.0, 16.0, 29.0, 44.0, 53.0, 44.0, 29.0, 16.0, 9.0]
  let bars = FixedArray::makei(heights.length(), fn(i) {
    let alpha = 0.85 - (i - 4).abs().to_double() * 0.155
    box(
      9,
      heights[i],
      at((27 + 12 * i).to_double(), 65.0 - heights[i])
      .set("key", i)
      .set("rx", "2.5")
      .set("opacity", alpha),
    )
  })
  let curve = attrs()
    .set("stroke", "var(--trace-teal)")
    .set("strokeWidth", "2.5")
    .set("strokeLinecap", "round")
  let baseline = attrs()
    .set("stroke", "currentColor")
    .set("strokeOpacity", ".32")
    .set("strokeWidth", "1.5")
    .set("strokeLinecap", "round")
  let marks = attrs()
    .set("stroke", "var(--trace-teal)")
    .set("strokeWidth", 2)
    .set("fill", "var(--paper)")
  h(
    "svg",
    cls("sample-symbol")
    .set("viewBox", "0 0 160 74")
    .set("aria-hidden", "true")
    .set("fill", "none"),
    [
      h("g", attrs().set("fill", "currentColor"), bars),
      svg_path("M7 57C49 57 51 6 80 6S111 57 153 57", curve),
      svg_path("M16 67H144", baseline),
      h("g", marks, [
        dot(80, 6, 4, attrs()),
        dot(7, 57, 3, attrs()),
        dot(153, 57, 3, attrs()),
      ]),
    ],
  )
}

///|
fn yield_controls(c : @sar.Config, patch : (@r.Props) -> Unit) -> @r.Node {
  panel_view(
    "抽样与判定",
    [
      setting(
        "抽样次数",
        c.runs.to_double(),
        fn(n) { patch(attrs().set("runs", n.to_int())) },
        min=1,
        max=1024,
        step="1",
        unit="次",
      ),
      setting(
        "起始种子",
        c.seed.to_double(),
        fn(v) { patch(attrs().set("seed", v.to_int())) },
        min=1,
        max=1.0e8,
        step="1",
      ),
      setting(
        "单位失配 σ",
        c.sigma,
        fn(v) { patch(attrs().set("sigma", v)) },
        min=0,
        max=30,
        unit="%",
      ),
      setting(
        "DNL 绝对上限",
        c.dLimit,
        fn(v) { patch(attrs().set("dLimit", v)) },
        min=0.001,
        max=100000,
        unit="LSB",
      ),
      setting(
        "INL 绝对上限",
        c.iLimit,
        fn(v) { patch(attrs().set("iLimit", v)) },
        min=0.001,
        max=100000,
        unit="LSB",
      ),
      note(
        "两侧独立高斯失配。由 m 个单位组成的支路相对 σ 为单位 σ / √m。物理值设置正下限。通过要求无失码、无回退且两项峰值均低于上限。修改参数后需重新抽样。",
      ),
    ],
    extra="lab-controls",
  )
}

///|
fn yield_table(
  r : @sar.YieldReport,
  page : Int32,
  show : (Int32) -> Unit,
  busy : Bool,
  replay : (Int32) -> Unit,
) -> @r.Node {
  let total = r.ordered.length()
  let columns = headers([
    "种子", "DNL", "INL", "失码", "回退", "判定", "复核",
  ])
  let count = Int32::max(0, Int32::min(10, total - page * 10))
  let rows = FixedArray::makei(count, fn(i) {
    let v = r.ordered[i + page * 10]
    let grade = cls(if v.pass { "sar-good" } else { "sar-bad" }).set(
      "data-grade", "",
    )
    let button = h(
      "button",
      cls("plain").set("disabled", busy).set("onClick", fn() { replay(v.seed) }),
      [txt("载入阵列")],
    )
    h("tr", attrs().set("key", v.seed), [
      cell_text(v.seed.to_string()),
      labeled_cell("DNL", quantity(v.dnl, digits=4)),
      labeled_cell("INL", quantity(v.inl, digits=4)),
      labeled_cell("失码", v.missing.to_string()),
      labeled_cell("回退", v.reversals.to_string()),
      h("td", grade, [txt(if v.pass { "通过" } else { "未通过" })]),
      h("td", attrs().set("data-end", ""), [button]),
    ])
  })
  let pager = div("lab-actions", [
    h(
      "button",
      attrs().set("disabled", page == 0).set("onClick", fn() { show(page - 1) }),
      [txt("上一页")],
    ),
    txt((page + 1).to_string() + " / " + ((total + 9) / 10).to_string()),
    h(
      "button",
      attrs()
      .set("disabled", 10 * (page + 1) >= total)
      .set("onClick", fn() { show(page + 1) }),
      [txt("下一页")],
    ),
  ])
  panel_view("失效优先排序", [
    div("scroll-table readings yield-list", [table_body(columns, rows)]),
    pager,
  ])
}

///|
fn yield_data(
  c : @sar.Config,
  rows : FixedArray[@sar.Trial],
) -> FixedArray[FixedArray[@report.Cell]] {
  FixedArray::makei(rows.length() + 1, fn(i) {
    if i == 0 {
      return [
        Text("seed"),
        Text("DNL_LSB"),
        Text("INL_LSB"),
        Text("missing"),
        Text("reversals"),
        Text("pass"),
        Text("DNL_limit"),
        Text("INL_limit"),
      ]
    }
    let v = rows[i - 1]
    [
      Numeric(v.seed.to_double()),
      Numeric(v.dnl),
      if v.inl.is_finite() {
        Numeric(v.inl)
      } else {
        Text("")
      },
      Numeric(v.missing.to_double()),
      Numeric(v.reversals.to_double()),
      Numeric(if v.pass { 1.0 } else { 0.0 }),
      Numeric(c.dLimit),
      Numeric(c.iLimit),
    ]
  })
}

///|
fn yield_chart(
  c : @sar.Config,
  r : @sar.YieldReport,
  rows : FixedArray[@sar.Trial],
  xlsx : (String) -> Unit,
) -> @r.Node {
  let total = rows.length()
  let plot = graph(
    [line_data("样本数", r.bins)],
    "绝对峰值 DNL (LSB)",
    "样本数",
    bars=true,
    min=0,
    max=r.ceiling,
    x1=if r.maximum == 0.0 { 1.0 } else { r.maximum },
  )
  let status = if total == c.runs {
    "抽样完成"
  } else {
    "已计算 " + total.to_string() + " / " + c.runs.to_string() + " 组"
  }
  let info = status +
    " · 最大 DNL " +
    compact(r.maximum, digits=4) +
    " LSB。首行对应优先复核的工况。"
  fn csv() -> Unit {
    csv_file("SAR_yield.csv", yield_data(c, rows))
  }
  fn excel() -> Unit {
    let sheet = @report.worksheet(
      yield_data(c, rows),
      fn(cell) { cell },
      decimal,
    )
    xlsx(sheet)
  }
  @r.fragment([
    plot,
    note(info),
    div("lab-actions", [
      toolbar_action("button sm", "", "导出 CSV", csv),
      toolbar_action("button sm", "", "导出 Excel", excel),
    ]),
  ])
}

///|
#export_name("yieldPage")
pub fn yield_page(
  a : @sar.Network,
  patch : (@r.Props) -> Unit,
  xlsx : (String) -> Unit,
  inspect_trial : (Int32) -> Unit,
) -> @r.Node {
  let c = a.c
  let trials : Trials[@sar.Trial] = use_trials(a)
  let (page, show) = @r.use_state(0)
  fn start() -> Unit {
    show(0)
    (trials.start)(c.runs, fn(i) { @sar.yield_trial(c, i).unwrap() })
  }
  let rows = trials.values
  let total = rows.length()
  let r = @r.memo(rows, fn() { @sar.yield_report(rows) })
  let percent = if total > 0 {
    quantity(100.0 * r.passed.to_double() / total.to_double())
  } else {
    "—"
  }
  let summary = stats([
    reading("样本良率", percent, unit="%"),
    reading("通过", r.passed.to_string() + " / " + total.to_string()),
    reading("出现失码", r.missing.to_string()),
    reading("出现回退", r.reversed.to_string()),
  ])
  let control = if trials.busy {
    toolbar_action("button sm primary", "", "停止抽样", trials.cancel)
  } else {
    toolbar_action(
      if total == 0 {
        "button sm"
      } else {
        "button sm primary"
      },
      "",
      "开始抽样",
      start,
    )
  }
  let progress = if trials.busy {
    h("progress", attrs().set("max", c.runs).set("value", total), [])
  } else {
    @r.empty()
  }
  let content = if total > 0 {
    yield_chart(c, r, rows, xlsx)
  } else {
    let props = cls("button primary")
      .set("disabled", trials.busy)
      .set("onClick", start)
    div("sar-empty", [
      trial_icon(),
      plain("strong", "准备抽样 " + ticks_text(c.runs) + " 组差分阵列"),
      plain(
        "p", "以当前种子为起点，逐组统计实际失码、码序回退及 DNL / INL。",
      ),
      h("button", props, [
        glyph("Play"),
        txt("运行 " + c.runs.to_string() + " 次 Monte Carlo"),
      ]),
    ])
  }
  let body = panel_view(
    "峰值 DNL 分布",
    [progress, content],
    mark="ChartNoAxesCombined",
    action=control,
  )
  let table = if total > 0 {
    yield_table(r, page, show, trials.busy, inspect_trial)
  } else {
    @r.empty()
  }
  div("tool-layout", [
    div("tool-main", [summary, body, table]),
    div("tool-controls", [yield_controls(c, patch)]),
  ])
}
