///|
pub(all) struct Frame {
  index : Int32
  start : Int32
  time : Double
  endTime : Double
  dc : Double
  clip : Int32
  freq : Double
  level : Double
  sndr : Double
  reason : String
}

///|
pub(all) struct Spread {
  incomplete : Int32
  worst : Int32?
  sndr : Double
  level : Double
  warnings : FixedArray[String]
}

///|
pub(all) struct FrameAnalysis {
  segments : FixedArray[Frame]
  stability : Spread
  p : FrameParams
}

///|
pub(all) struct FrameParams {
  n : Int32
}

///|
#export_name("frameCsv")
pub fn frame_csv(a : FrameAnalysis, name : String) -> Unit {
  let cells : FixedArray[FixedArray[@report.Cell]] = FixedArray::makei(
    a.segments.length() + 1,
    fn(i) {
      if i == 0 {
        return [
          Text("Frame"),
          Text("Start sample"),
          Text("Last sample"),
          Text("First time (s)"),
          Text("Last time (s)"),
          Text("DC (FS)"),
          Text("Over range"),
          Text("Fundamental (Hz)"),
          Text("Level (dBFS)"),
          Text("SNDR (dB)"),
          Text("Status"),
        ]
      }
      let r = a.segments[i - 1]
      let status = if r.reason != "" {
        r.reason
      } else if r.clip > 0 {
        "超出满量程"
      } else {
        "OK"
      }
      [
        Numeric((r.index + 1).to_double()),
        Numeric(r.start.to_double()),
        Numeric((r.start + a.p.n - 1).to_double()),
        Numeric(r.time),
        Numeric(r.endTime),
        Numeric(r.dc),
        Numeric(r.clip.to_double()),
        Numeric(r.freq),
        Numeric(r.level),
        Numeric(r.sndr),
        Text(status),
      ]
    },
  )
  csv_file(name + "_frames.csv", cells)
}

///|
fn level(v : Double, unit : String) -> String {
  if v.is_finite() {
    @format.metric(v, 2) + " " + unit
  } else {
    "—"
  }
}

///|
fn frame_details(
  r : Frame,
  n : Int32,
  disabled : Bool,
  inspect_frame : (Int32) -> Unit,
) -> @r.Node {
  let title = "第 " +
    (r.index + 1).to_string() +
    " 段 · 样本 " +
    @format.thousands(r.start.to_double()) +
    " – " +
    @format.thousands((r.start + n - 1).to_double())
  let time = "时间 " +
    @format.time_label(r.time, 6) +
    " – " +
    @format.time_label(r.endTime, 6)
  let info = if r.reason != "" {
    r.reason
  } else {
    "基波 " + @format.hz(r.freq, 5) + " · " + level(r.level, "dBFS")
  }
  let clip = if r.clip > 0 {
    " · " + r.clip.to_string() + " 点超出满量程"
  } else {
    ""
  }
  let p = cls("button sm")
    .set("disabled", disabled)
    .set("onClick", fn() { inspect_frame(r.index) })
  div("frame-read", [
    h("div", attrs().set("aria-live", "polite"), [
      plain("strong", title),
      div("frame-details", [plain("span", time), plain("span", info + clip)]),
    ]),
    h("button", p, [txt("查看该段频谱")]),
  ])
}

///|
priv struct SelectedFrame {
  params : FrameParams
  index : Int32
}

///|
/// Prefer a previous selection for the same analysis, then the first
/// unusable or clipped frame, then the worst measurable frame.
#export_name("framePanel")
pub fn frame_panel(
  a : FrameAnalysis,
  file_name : String,
  disabled : Bool,
  prior : Int32,
  remember : (Int32) -> Unit,
  open : (Int32) -> Unit,
) -> @r.Node {
  let initial : SelectedFrame = { params: a.p, index: prior, }
  let (choice, set) = @r.use_state(initial)
  let strip = @r.element_ref()
  let s = a.stability
  let rows = a.segments
  let worst = s.worst.unwrap_or(-1)
  let mut anomaly = -1
  let mut valid = 0
  let mut low = 0.0
  let mut high = 1.0
  for r in rows {
    if anomaly < 0 && (r.reason != "" || r.clip > 0) {
      anomaly = r.index
    }
    if r.sndr.is_finite() {
      valid += 1
      low = Double::min(low, r.sndr)
      high = Double::max(high, r.sndr)
    }
  }
  let selected = if @r.same(choice.params, a.p) { choice.index } else { prior }
  let focus = if selected >= 0 && selected < rows.length() {
    selected
  } else if anomaly >= 0 {
    anomaly
  } else {
    Int32::max(0, worst)
  }
  fn choose(index : Int32) -> Unit {
    set({ params: a.p, index, })
    remember(index)
  }
  let row = rows[focus]
  @r.sync(row, fn() { strip.current.reveal_child(row.index) })
  let summary = stats([
    reading("有效段", valid.to_string() + " / " + rows.length().to_string()),
    reading(
      "最低 SNDR",
      if worst >= 0 {
        level(rows[worst].sndr, "dB")
      } else {
        "—"
      },
    ),
    reading("SNDR 极差", level(s.sndr, "dB")),
    reading("基波电平极差", level(s.level, "dB")),
  ])
  let warnings = if s.warnings.length() > 0 {
    h("p", cls("hint warning"), [
      txt(
        s.warnings.iter().join("，") +
        "。请核对各段是否适合一起平均。",
      ),
    ])
  } else {
    @r.empty()
  }
  let actions = div("frame-actions", [
    plain("strong", "逐段 SNDR · dB"),
    if anomaly >= 0 {
      toolbar_action("plain", "", "首个异常段", fn() { choose(anomaly) })
    } else {
      @r.empty()
    },
    if worst >= 0 {
      toolbar_action("plain", "", "定位最低段", fn() { choose(worst) })
    } else {
      @r.empty()
    },
  ])
  let buttons = FixedArray::makei(rows.length(), fn(i) {
    let item = rows[i]
    let id = (item.index + 1).to_string()
    let name = "第 " + id + " 段"
    let state = if item.reason != "" || item.clip > 0 {
      "bad"
    } else if i == worst {
      "lowest"
    } else {
      ""
    }
    let clip = if item.clip > 0 { " · 超出满量程" } else { "" }
    let title = if item.reason != "" {
      item.reason
    } else {
      name + " · " + level(item.sndr, "dB") + clip
    }
    let setting = cls(state)
      .set("key", i)
      .set("aria-label", "选择" + name)
      .set("aria-pressed", focus == i)
      .set("title", title)
      .set("onClick", fn() { choose(item.index) })
    let height = if item.reason != "" || !item.sndr.is_finite() {
      3.0
    } else {
      Double::max(3.0, 40.0 * (item.sndr - low) / (high - low))
    }
    let bar = h(
      "i",
      attrs().set(
        "style",
        attrs().set("height", @format.decimal(height) + "px"),
      ),
      [],
    )
    h("button", setting, [
      plain("span", @format.metric(item.sndr, 2)),
      bar,
      plain("span", "#" + id),
    ])
  })
  let notice = if disabled {
    h("p", cls("small-note"), [txt("请先应用已修改的分析设置。")])
  } else {
    @r.empty()
  }
  let download = toolbar_action("plain", "Download", "导出分段 CSV", fn() {
    frame_csv(a, file_name)
  })
  panel_view(
    "分段检查",
    [
      summary,
      warnings,
      actions,
      h("div", cls("frame-strip").set("ref", strip), buttons),
      frame_details(row, a.p.n, disabled, open),
      notice,
    ],
    mark="Activity",
    action=download,
    extra="frames",
  )
}
