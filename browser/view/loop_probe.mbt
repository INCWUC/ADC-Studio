///|
/// One time-domain row per sample including physical trial decisions.
/// Keep the historic plain numeric CSV dialect and final CRLF so a file
/// can be imported as a waveform, including in tools that do not unquote.
#export_name("loopNodes")
pub fn loop_nodes(r : @shaping.LoopRun, a : @sar.Network, fs : Double) -> Unit {
  let header = StringBuilder()
  header.write_string(
    "n,time_s,output,input_LSB,EF_LSB,CIFF_LSB,DAC_center_LSB,residue_LSB,stored_LSB,s1_LSB,s2_LSB,flags",
  )
  for k in 1..<=a.n {
    header.write_string(",D")
    header.write_string(k.to_string())
  }
  let chunks = @report.numeric_csv(header.to_string(), r.samples.length(), fn(
    j,
  ) {
    let line = StringBuilder()
    line.write_string(j.to_string())
    for
      v in [
        j.to_double() / fs,
        r.samples[j],
        r.input[j],
        r.ef[j],
        r.ci[j],
        r.dac[j],
        r.residue[j],
        r.stored[j],
        r.firstState[j],
        r.secondState[j],
      ] {
      line.write_char(',')
      line.write_string(decimal(v))
    }
    line.write_char(',')
    line.write_string(r.flags[j].to_string())
    for i in 0..<a.n {
      line.write_string(if ((r.masks[j] >> i) & 1) != 0 { ",1" } else { ",0" })
    }
    line.to_string()
  })
  let last = chunks.length() - 1
  chunks[last] = chunks[last] + "\r\n"
  @r.save_parts("loop_state.csv", chunks, "text/csv;charset=utf-8")
}

///|
fn probe_rows(
  v : @shaping.Probe,
  a : @sar.Network,
) -> FixedArray[FixedArray[@report.Cell]] {
  FixedArray::makei(v.steps.length() + 1, fn(i) {
    if i == 0 {
      return [
        Text("sample"),
        Text("cycle"),
        Text("trial_LSB"),
        Text("settled_LSB"),
        Text("noise_LSB"),
        Text("threshold_shift_LSB"),
        Text("margin_LSB"),
        Text("decision"),
        Text("retained_LSB"),
      ]
    }
    let k = i - 1
    let row = v.steps[k]
    [
      Numeric(v.index.to_double()),
      Numeric(i.to_double()),
      Numeric(row.trial),
      Numeric(row.settled),
      Numeric(row.noise),
      Numeric(a.shift[k]),
      Numeric(v.margins[k]),
      Numeric(row.decision.to_double()),
      Numeric(row.dac),
    ]
  })
}

///|
fn probe_table(v : @shaping.Probe, a : @sar.Network) -> @r.Node {
  let labels = [
    "拍次", "试探", "建立后", "比较噪声", "净差值", "判决", "保留 DAC",
  ]
  let columns = FixedArray::makei(labels.length(), fn(k) {
    plain("th", labels[k])
  })
  fn data(k : Int32, s : String) -> @r.Node {
    h("td", attrs().set("data-label", labels[k]), [txt(s)])
  }
  let rows = FixedArray::makei(v.steps.length(), fn(j) {
    let row = v.steps[j]
    let difference = cls(if row.decision != 0 { "sar-good" } else { "" }).set(
      "data-label", "净差值",
    )
    h("tr", attrs().set("key", j), [
      cell_text("D" + (j + 1).to_string()),
      data(1, compact(row.trial, digits=4)),
      data(2, compact(row.settled, digits=4)),
      data(3, quantity(row.noise, digits=5)),
      h("td", difference, [txt(compact(v.margins[j], digits=5))]),
      h("td", attrs().set("data-end", "判决"), [
        plain("b", row.decision.to_string()),
      ]),
      data(6, compact(row.dac, digits=4)),
    ])
  })
  panel_view(
    "逐拍回放 · " + a.n.to_string() + " 次比较",
    [
      div("scroll-table readings trial-list", [table_body(columns, rows)]),
      note(
        "单位为目标 LSB。净差值为 v + 失调 + 本拍噪声 − 建立后电压 − 门限偏移。最后的保留值加上半个目标 LSB 得到反馈用 DAC 码中心。",
      ),
    ],
    action=csv_action("导出本次判决", "NS_trials.csv", fn() {
      probe_rows(v, a)
    }),
  )
}

///|
fn probe_graph(
  r : @shaping.LoopRun,
  i : Int32,
  pick : (Int32) -> Unit,
  mode : String,
) -> @r.Node {
  let n = Int32::min(96, r.samples.length())
  let start = Int32::max(0, Int32::min(i - 32, r.samples.length() - n))
  fn trace(label : String, y : FixedArray[Double]) -> Series {
    line_data(label, FixedArray::makei(n, fn(k) { y[start + k] }))
  }
  let lines : FixedArray[Series] = match mode {
    "state" => [trace("s₁", r.firstState), trace("s₂", r.secondState)]
    "input" => [trace("采样输入", r.input), trace("DAC 码中心", r.dac)]
    _ => [trace("残差", r.residue), trace("EF", r.ef), trace("CIFF", r.ci)]
  }
  graph(
    lines,
    "样本序号",
    "LSB",
    x0=start.to_double(),
    x1=(start + n - 1).to_double(),
    integerTicks=true,
    selected=i - start,
    onSelect=fn(v) { pick(start + v) },
  )
}

///|
fn probe_controls(
  marks : @shaping.Landmarks,
  i : Int32,
  n : Int32,
  pick : (Int32) -> Unit,
) -> @r.Node {
  let steps = div("lab-actions ns-steps", [
    icon_button(
      "前一样本",
      glyph("ChevronLeft"),
      fn() { pick(i - 1) },
      "",
      i == 0,
    ),
    number_input(
      "样本序号",
      i.to_double(),
      fn(v) { pick(v.to_int()) },
      min=0,
      max=(n - 1).to_double(),
      step="1",
    ),
    icon_button(
      "后一样本",
      glyph("ChevronRight"),
      fn() { pick(i + 1) },
      "",
      i == n - 1,
    ),
    toolbar_action("button sm", "", "最大残差", fn() { pick(marks.peak) }),
    h(
      "button",
      cls("button sm")
      .set("disabled", marks.fault < 0)
      .set("onClick", fn() { pick(marks.fault) }),
      [txt("首个越界")],
    ),
  ])
  let pct = decimal(100.0 * i.to_double() / Int32::max(1, n - 1).to_double()) +
    "%"
  let slider = cls("ns-seek scrub")
    .set("type", "range")
    .set("style", attrs().set("--pct", pct))
    .set("min", 0)
    .set("max", n - 1)
    .set("value", i)
    .set("aria-label", "浏览样本")
    .set("onChange", fn(e : @r.Event) {
      pick(numeric_value(e.value()).to_int())
    })
  @r.fragment([steps, h("input", slider, [])])
}

///|
fn probe_flow(v : @shaping.Probe, r : @shaping.LoopRun, fs : Double) -> @r.Node {
  let i = v.index
  fn node(label : String, x : Double) -> @r.Node {
    wrap("div", [plain("span", label), plain("b", compact(x, digits=5))])
  }
  let flow = div("ns-flow", [
    node("采样 x", r.input[i]),
    glyph("ArrowRight"),
    node("比较输入 v", v.input),
    glyph("ArrowRight"),
    node("数字码", v.code),
    div("ns-return", [
      plain("span", "EF " + compact(r.ef[i], digits=5)),
      plain("span", "CIFF " + compact(r.ci[i], digits=5)),
      plain("span", "存储 e " + compact(r.stored[i], digits=5)),
    ]),
  ])
  let details = "第 " +
    i.to_string() +
    " 点，时刻 " +
    compact(i.to_double() * 1.0e6 / fs, digits=6) +
    " µs。实际 DAC 码中心 " +
    compact(r.dac[i], digits=6) +
    " LSB，残差 " +
    compact(r.residue[i], digits=6) +
    " LSB。存储量取 x + EF − DAC 码中心，再叠加残差噪声。"
  @r.fragment([flow, note(details)])
}

///|
pub(all) struct ProbeInput {
  p : @shaping.LoopConfig
  r : @shaping.LoopRun
  a : @sar.Network
  fs : Double
}

///|
#export_name("probePage")
pub fn probe_page(o : ProbeInput) -> @r.Node {
  let (index, pick) = @r.use_state(0)
  let (signals, set) = @r.use_state("residue")
  let r = o.r
  let i = Int32::max(0, Int32::min(index, o.p.n - 1))
  let marks = @r.memo(r.residue, fn() { r.landmarks() })
  guard r.probe(o.p, o.a, i) is Some(v) else {
    return div("hint warning", [txt("当前样本无法回放。")])
  }
  let tabs = segments(
    [
      ("residue", "残差与反馈"),
      ("state", "积分状态"),
      ("input", "输入与 DAC"),
    ],
    signals,
    set,
    small=true,
  )
  let panel = panel_view(
    "内部节点",
    [
      probe_graph(r, i, pick, signals),
      probe_controls(marks, i, o.p.n, pick),
      probe_flow(v, r, o.fs),
    ],
    mark="Activity",
    action=tabs,
  )
  @r.fragment([panel, probe_table(v, o.a)])
}
