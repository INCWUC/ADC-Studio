///|
fn scan_table_export(s : ScanDisplay) -> @r.Node {
  let headers : FixedArray[String] = [
    "case", "fin_Hz", "SNDR_dB", "ENOB_bit", "SFDR_dBc", "peak_LSB", "overload",
    "limited", "digital_rail", "issue", "seed", "delta_first_dB", "input_bin",
  ]
  scan_export(s, "NS_scan.csv", headers, fn(i, row) {
    let point = s.cases[i]
    let seed = point.p.seed.to_double()
    match row.trial {
      None =>
        [
          Text(point.name),
          Text(""),
          Text(""),
          Text(""),
          Text(""),
          Text(""),
          Text(""),
          Text(""),
          Text(""),
          Text(row.error),
          Numeric(seed),
          Text(""),
          Text(""),
        ]
      Some(v) =>
        [
          Text(point.name),
          scan_numeric(v.fin),
          scan_numeric(v.sndr),
          scan_numeric(v.enob),
          scan_numeric(v.sfdr),
          scan_numeric(v.peak),
          Numeric(v.clips.to_double()),
          Numeric(v.limited.to_double()),
          Numeric(v.rail.to_double()),
          Text(row.error),
          Numeric(seed),
          scan_numeric(s.delta(i)),
          Numeric(v.bin.to_double()),
        ]
    }
  })
}

///|
fn scan_row(
  s : ScanDisplay,
  j : Int32,
  apply : (@shaping.LoopConfig) -> Unit,
) -> @r.Node {
  let entry = s.rows[j]
  let point = s.cases[j]
  let info = match entry.trial {
    Some(v) if s.mode == "osr" =>
      div("lab-note", [
        txt(frequency(v.fin, digits=6) + " · Bin " + v.bin.to_string()),
      ])
    _ => @r.empty()
  }
  let score = entry.score()
  let percent = if score.is_finite() { clamp(score / 1.6, 0, 100) } else { 0.0 }
  let bar = div(if s.stats.best == j { "ns-score best" } else { "ns-score" }, [
    h(
      "div",
      attrs().set("style", attrs().set("width", decimal(percent) + "%")),
      [],
    ),
    plain("b", quantity(score)),
  ])
  let label = if s.mode == "ablation" { "差值 dB" } else { "ENOB" }
  let enob = match entry.trial {
    Some(v) => quantity(v.enob)
    None => "—"
  }
  let peak = match entry.trial {
    Some(v) => compact(v.peak)
    None => "—"
  }
  let issue = if entry.error == "" {
    "有效"
  } else if entry.trial is None {
    "未计算"
  } else {
    entry.error
  }
  let status = cls(if entry.error == "" { "sar-good" } else { "sar-bad" })
    .set("title", entry.error)
    .set("data-grade", "")
  let button = cls("plain")
    .set("disabled", entry.trial is None || s.busy)
    .set("onClick", fn() { apply(point.p) })
  h("tr", attrs().set("key", j), [
    wrap("td", [txt(point.name), info]),
    h("td", attrs().set("data-label", "SNDR (dB)"), [bar]),
    h("td", attrs().set("data-label", label), [
      txt(
        if s.mode == "ablation" {
          quantity(s.delta(j), digits=3)
        } else {
          enob
        },
      ),
    ]),
    h("td", attrs().set("data-label", "峰值 LSB"), [txt(peak)]),
    h("td", status, [txt(issue)]),
    h("td", attrs().set("data-end", ""), [h("button", button, [txt("载入")])]),
  ])
}

///|
fn scan_summary(s : ScanDisplay) -> @r.Node {
  let st = s.stats
  if s.mode == "repeat" && s.rows.length() > 0 {
    return div("ns-readout", [
      readout(
        "有效数",
        st.count.to_string() + " / " + s.rows.length().to_string(),
      ),
      readout("均值", quantity(st.mean, digits=3) + " dB"),
      readout("标准差", quantity(st.deviation, digits=3) + " dB"),
      readout("最低值", quantity(st.low, digits=3) + " dB"),
    ])
  }
  if st.best < 0 {
    return @r.empty()
  }
  div("hint", [
    plain("b", "已完成组中最高"),
    txt(" " + s.cases[st.best].name + " · " + quantity(st.high) + " dB"),
  ])
}

///|
#export_name("loopScan")
pub fn loop_scan(io : ScanDriver, noise : Bool) -> @r.Node {
  let (mode, set) = @r.use_state(
    if noise {
      "ablation"
    } else {
      "architecture"
    },
  )
  let s = use_scan(io, mode)
  let no_gain = mode == "gain" && !io.p.can_scan_gain()
  let selection = selector(
    "扫描项目",
    [
      ("architecture", "架构对照"),
      ("ablation", "逐项关闭误差"),
      ("repeat", "噪声重复试验"),
      ("level", "输入幅度"),
      ("osr", "过采样率"),
      ("gain", "反馈增益"),
    ],
    mode,
    set,
  )
  let controls = if s.busy {
    toolbar_action("button sm", "Square", "停止扫描", s.stop)
  } else {
    h(
      "button",
      cls("button sm primary").set("disabled", no_gain).set("onClick", s.start),
      [glyph("Play"), txt("开始扫描")],
    )
  }
  let count = s.rows.length().to_string() +
    " / " +
    s.cases.length().to_string() +
    " 组"
  let info = match mode {
    "gain" if no_gain => "当前结构没有可扫的反馈增益。"
    "osr" =>
      "每组按窗宽重选相干频点，通常在带宽的 36% 附近。表中列出实际输入频率和频点。"
    "ablation" =>
      "每次只关闭一个误差源，保留重构系数。各行差值相对第一行，不能直接相加。"
    "repeat" =>
      "固定阵列，仅改变噪声种子。对有效 SNDR 的分贝数值计算均值和样本标准差。"
    _ => "固定阵列、相干频点与随机种子。"
  }
  let table = if s.rows.length() == 0 {
    @r.empty()
  } else {
    let head = [
      "工况",
      "SNDR (dB)",
      if mode == "ablation" {
        "差值 dB"
      } else {
        "ENOB"
      },
      "峰值 LSB",
      "状态",
      "操作",
    ]
    let columns = FixedArray::makei(head.length(), fn(i) {
      plain("th", head[i])
    })
    let rows = FixedArray::makei(s.rows.length(), fn(i) {
      scan_row(s, i, io.apply)
    })
    div("scroll-table readings scan-list", [table_body(columns, rows)])
  }
  let errors : Array[@r.Node] = []
  for i in 0..<s.rows.length() {
    if s.rows[i].trial is None {
      errors.push(note(s.cases[i].name + "　" + s.rows[i].error))
    }
  }
  panel_view(
    "同条件扫描",
    [
      div("lab-actions", [
        selection,
        controls,
        h("span", cls("lab-note"), [txt(count)]),
      ]),
      s.progress(),
      note(
        info +
        " 越界、限幅和无效点不参与统计。更改配置或切换视图会清除记录。",
      ),
      scan_summary(s),
      table,
      @r.fragment(FixedArray::from_array(errors[:])),
    ],
    mark="GitCompareArrows",
    extra="ns-scan",
    action=scan_table_export(s),
  )
}
