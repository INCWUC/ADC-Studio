///|
fn redundancy_export(
  a : @sar.Network,
  r : @sar.Redundancy,
) -> FixedArray[FixedArray[@report.Cell]] {
  FixedArray::makei(a.n + 1, fn(i) {
    if i == 0 {
      return [
        Text("cycle"),
        Text("weight"),
        Text("nominal_overlap"),
        Text("overlap"),
        Text("early"),
        Text("late"),
        Text("bound"),
        Text("margin"),
        Text("required_ns"),
      ]
    }
    let v = r.rows[i - 1]
    [
      Numeric(i.to_double()),
      Numeric(a.actual[i - 1]),
      Numeric(v.nominal),
      Numeric(v.overlap),
      Numeric(v.early),
      Numeric(v.late),
      Numeric(v.bound),
      Numeric(v.margin),
      Numeric(v.required),
    ]
  })
}

///|
fn margin_table(a : @sar.Network, r : @sar.Redundancy) -> @r.Node {
  let labels : FixedArray[String] = [
    "拍", "位权", "重叠", "提前容限", "滞后容限", "建立上界", "裕量",
    "所需 ns",
  ]
  let rows = FixedArray::makei(a.n, fn(i) {
    let v = r.rows[i]
    let items = [
      a.actual[i],
      v.overlap,
      v.early,
      v.late,
      v.bound,
      v.margin,
      v.required,
    ]
    let values = FixedArray::makei(items.length(), fn(j) {
      let x = items[j]
      let p = cls(if x < 0.0 { "sar-bad" } else { "" })
        .set("data-label", labels[j + 1])
        .set("key", j)
      h("td", p, [txt(compact(x, digits=4))])
    })
    h("tr", attrs().set("key", i), [
      cell_text(branch_name(i)),
      @r.fragment(values),
    ])
  })
  div("scroll-table readings margin-list", [table_body(headers(labels), rows)])
}

///|
fn budget_note(r : @sar.Redundancy) -> @r.Node {
  let n = r.rows.iter().filter(fn(v) { v.margin < 0.0 }).count()
  let detail = if n == 0 {
    "每拍建立误差上界均在估算预算内。"
  } else {
    "有 " +
    n.to_string() +
    " 拍超出估算预算，请检查右侧时序设置。"
  }
  let codes = if !r.integer {
    "非整数位权仅报告模拟覆盖与判决树结果。"
  } else if r.gaps.length() > 0 {
    let text = FixedArray::makei(Int32::min(12, r.gaps.length()), fn(i) {
      r.gaps[i].to_string()
    })
    "首批不可达码 " + text.iter().join("、")
  } else {
    ""
  }
  div(if n > 0 { "hint warning" } else { "hint" }, [txt(detail + " " + codes)])
}

///|
#export_name("sarRedundancy")
pub fn sar_redundancy(
  a : @sar.Network,
  patch : (@r.Props) -> Unit,
  compare : (@sar.Network) -> FixedArray[Double],
) -> @r.Node {
  let c = a.c
  let r = @sar.redundancy(a)
  let measured = @r.memo(a, fn() {
    @sar.transfer(a, { weights: c.weights, bias: 0, }).unwrap()
  })
  let dynamic = @r.memo(a, fn() { compare(a) })
  let mut worst = @double.infinity
  for row in r.rows {
    worst = Double::min(worst, row.margin)
  }
  let summary = stats([
    reading("额外比较", (a.n - c.bits).to_string(), unit="拍"),
    reading(
      "权重不可达码",
      if r.integer {
        r.gaps.length().to_string()
      } else {
        "—"
      },
    ),
    reading("实际失码", measured.missing.to_string()),
    reading("最小裕量", compact(worst), unit="LSB"),
  ])
  let plot = graph(
    [
      line_data(
        "实际重叠",
        FixedArray::makei(a.n, fn(i) { r.rows[i].overlap }),
      ),
      line_data(
        "剩余裕量",
        FixedArray::makei(a.n, fn(i) { r.rows[i].margin }),
      ),
    ],
    "比较拍次",
    "LSB",
    integerTicks=true,
    x0=1,
    x1=a.n.to_double(),
    points=true,
  )
  let details = panel_view(
    "逐位容错预算",
    [
      budget_note(r),
      plot,
      margin_table(a, r),
      note(
        "单位为 LSB。重叠 = 后续实际位权和 + 1 − 当前位权。容限包含半个 LSB 误差预算，所需时间基于上一拍残余上界与单极点建立模型。横线代表静态预算已用尽。权重组合可达不保证实际判决一定命中。",
      ),
      csv_action("导出逐拍预算", "SAR_budget.csv", fn() {
        redundancy_export(a, r)
      }),
    ],
    mark="ChartNoAxesCombined",
  )
  let names = ["当前设计", "充分建立、零失调", "二进制基线"]
  let rows = FixedArray::makei(names.length(), fn(i) {
    h("div", cls("lab-between").set("key", i), [
      plain("span", names[i]),
      plain("b", quantity(dynamic[i]) + " dB"),
    ])
  })
  let baseline = panel_view(
    "SNDR 对照",
    [
      @r.fragment(rows),
      note(
        "相同的 8,192 点正弦。二进制基线沿用 Cu、分段、时序和失配种子，移除自定义修调。两种拓扑的实际电容和失配分布会有差异。",
      ),
    ],
    extra="lab-controls",
  )
  div("tool-layout", [
    div("tool-main", [summary, details]),
    div("tool-controls", [sar_timing(a, patch), baseline]),
  ])
}
