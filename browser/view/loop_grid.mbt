///|
fn grid_export(
  s : ScanDisplay,
  p : @shaping.LoopConfig,
  fs : Double,
) -> @r.Node {
  let headers : FixedArray[String] = [
    "loop", "G", "leak", "sndr_dB", "clips", "seed", "fs_Hz", "fin_Hz", "OSR", "n",
    "limited", "rail", "status",
  ]
  scan_export(s, "sweep.csv", headers, fn(i, row) {
    let c = s.cases[i].p
    let empty = @report.Cell::Text("")
    [
      Text(c.architecture),
      Numeric(c.gain),
      Numeric(c.leak),
      scan_numeric(row.score()),
      match row.trial {
        Some(v) => Numeric(v.clips.to_double())
        None => empty
      },
      Numeric(p.seed.to_double()),
      Numeric(fs),
      match row.trial {
        Some(v) => Numeric(v.fin)
        None => empty
      },
      Numeric(p.osr.to_double()),
      Numeric(p.n.to_double()),
      match row.trial {
        Some(v) => Numeric(v.limited.to_double())
        None => empty
      },
      match row.trial {
        Some(v) => Numeric(v.rail.to_double())
        None => empty
      },
      Text(row.error),
    ]
  })
}

///|
/// Legend and cells share the same piecewise sRGB interpolation.
let heat_ramp : FixedArray[String] = [
  "#d8f5f6", "#90dbec", "#509cf1", "#2f66d3", "#253ead",
]

///|
fn heat_color(score : Double, s : @shaping.ScanStatistics) -> @r.Props {
  let frac = if s.high == s.low {
    0.0
  } else {
    clamp((score - s.low) / (s.high - s.low), 0, 1)
  }
  let n = frac * (heat_ramp.length() - 1).to_double()
  let i = Int32::min(n.floor().to_int(), heat_ramp.length() - 2)
  let pct = decimal((n - i.to_double()) * 100.0)
  let background = "color-mix(in srgb, " +
    heat_ramp[i + 1] +
    " " +
    pct +
    "%, " +
    heat_ramp[i] +
    ")"
  let color = if frac >= 0.688 {
    "#fff"
  } else if frac > 0.57 {
    "#010409"
  } else {
    "#082044"
  }
  attrs().set("color", color).set("backgroundColor", background)
}

///|
fn heat_cell(
  s : ScanDisplay,
  i : Int32,
  focus : Int32,
  pick : (Int32) -> Unit,
) -> @r.Node {
  let cell = s.cases[i].p
  let label = "增益 " +
    quantity(cell.gain) +
    " 泄漏 " +
    compact(cell.leak * 100.0) +
    "%"
  let ready = i < s.rows.length()
  let p = cls(if i == focus { "active" } else { "" })
    .set("key", i)
    .set("onClick", fn() { pick(i) })
    .set("disabled", !ready)
    .set("aria-pressed", focus == i)
    .set("aria-label", label)
  if !ready {
    return h("button", p.set("title", "等待计算"), [txt("·")])
  }
  let row = s.rows[i]
  let x = row.score()
  let good = row.error == "" && x.is_finite()
  let hint = if row.error != "" {
    row.error
  } else {
    "G = " + quantity(cell.gain) + " · " + quantity(x) + " dB"
  }
  let style = if good {
    heat_color(x, s.stats)
  } else {
    attrs().set("color", "var(--red)").set("backgroundColor", "var(--blush)")
  }
  h("button", p.set("title", hint).set("style", style), [
    txt(if good { quantity(x, digits=1) } else { "—" }),
  ])
}

///|
fn heat_panel(
  s : ScanDisplay,
  p : @shaping.LoopConfig,
  fs : Double,
  focus : Int32,
  pick : (Int32) -> Unit,
) -> @r.Node {
  let gains = @shaping.gains()
  let leaks = @shaping.leaks()
  let items : Array[@r.Node] = []
  for k in 0..<leaks.length() {
    items.push(plain("span", compact(leaks[k] * 100.0, digits=1)))
    for j in 0..<gains.length() {
      items.push(heat_cell(s, k * gains.length() + j, focus, pick))
    }
  }
  items.push(wrap("span", []))
  for g in gains {
    items.push(plain("span", quantity(g)))
  }
  let caption = if p.architecture == "Hybrid" {
    "EF 反馈增益 G"
  } else {
    "反馈增益 G"
  }
  let gradient = "linear-gradient(to right, " + heat_ramp[:].join(",") + ")"
  let legend = div("gradient-key", [
    txt(quantity(s.stats.low, digits=1)),
    h("div", attrs().set("style", attrs().set("background", gradient)), []),
    txt(quantity(s.stats.high, digits=1) + " dB"),
  ])
  let locate = h(
    "button",
    cls("button sm")
    .set("disabled", s.stats.best < 0)
    .set("onClick", fn() { pick(s.stats.best) }),
    [txt("定位最佳点")],
  )
  let status = "已完成 " +
    s.rows.length().to_string() +
    " / " +
    s.cases.length().to_string() +
    "　有效 " +
    s.stats.count.to_string() +
    " 组"
  let control = if s.busy {
    toolbar_action("plain", "", "停止扫描", s.stop)
  } else if s.rows.length() < s.cases.length() {
    toolbar_action("plain", "", "重新扫描", s.start)
  } else {
    @r.empty()
  }
  panel_view(
    "SNDR 热力图",
    [
      div("heat-label", [txt("环路泄漏 (%)")]),
      div("heat-scroll", [div("heat-table", FixedArray::from_array(items[:]))]),
      div("heat-foot", [txt(caption)]),
      div("inline-actions", [legend, locate]),
      div("lab-actions", [h("span", cls("lab-note"), [txt(status)]), control]),
      s.progress(),
    ],
    mark="Grid2X2",
    action=grid_export(s, p, fs),
  )
}

///|
#export_name("loopGrid")
pub fn loop_grid(
  io : ScanDriver,
  change : (@shaping.LoopConfig) -> Unit,
  publish : (@shaping.LoopConfig) -> Unit,
) -> @r.Node {
  let fallback = !io.p.can_scan_gain()
  let p = @r.memo(io.p, fn() {
    if fallback {
      { ..io.p, architecture: "CIFF", }
    } else {
      io.p
    }
  })
  let network = @r.memo_all([@r.dep(p), @r.dep(io.sar)], fn() {
    let c = @shaping.array_config(p, io.sar)
    @sar.build(c, c.seed)
  })
  let s = use_scan({ ..io, p, }, "grid")
  let (spot, pick) = @r.use_state(-1)
  @r.sync(s.cases, fn() { pick(-1) })
  guard network is Some(a) else {
    return div("hint warning", [txt("SAR 参数超出范围。")])
  }
  let focus = if spot < 0 { Int32::max(0, s.stats.best) } else { spot }
  let c = s.cases[focus].p
  let row = if focus < s.rows.length() { Some(s.rows[focus]) } else { None }
  let score = match row {
    Some(v) => v.score()
    None => @double.not_a_number
  }
  let ready = match row {
    Some(v) => v.trial is Some(_)
    None => false
  }
  let label = match row {
    None => "等待计算"
    Some(v) if v.error != "" => v.error
    _ => quantity(score) + " dB"
  }
  let summary = stats([
    reading("最高有效 SNDR", quantity(s.stats.high), unit="dB"),
    reading("选中增益 G", quantity(c.gain)),
    reading("选中泄漏", compact(c.leak * 100.0, digits=1), unit="%"),
    reading("选中 SNDR", quantity(score), unit="dB"),
  ])
  let message = "G = " +
    quantity(c.gain) +
    " · 泄漏 " +
    compact(c.leak * 100.0, digits=1) +
    "% · " +
    label
  let actions = div("card studio-actions", [
    plain("span", message),
    div("lab-actions", [
      h(
        "button",
        cls("button sm")
        .set("disabled", !ready)
        .set("onClick", fn() { (io.apply)(c) }),
        [txt("应用到闭环")],
      ),
      h(
        "button",
        cls("button primary sm")
        .set("disabled", !ready)
        .set("onClick", fn() { publish(c) }),
        [txt("查看所选频谱"), glyph("ArrowRight")],
      ),
    ]),
  ])
  let hint = div("hint", [
    glyph("Info"),
    wrap("div", [
      if fallback {
        plain(
          "p", "原架构没有可扫的增益与泄漏，当前用一阶 CIFF 预览。",
        )
      } else {
        @r.empty()
      },
      txt(
        "使用架构仿真的 " +
        ticks_text(p.n) +
        " 点、" +
        p.win +
        " 窗和同一随机种子。修改右侧设置会同步实验室，点击「应用到闭环」后更新增益与泄漏。越界、限幅或无法计算的点不参与排序。",
      ),
    ]),
  ])
  let main = div("tool-main", [
    summary,
    heat_panel(s, p, a.c.fs * 1.0e6, focus, pick),
    actions,
    hint,
  ])
  div("lab sar-lab", [
    div("tool-layout", [main, loop_controls(p, a, change, false, true)]),
  ])
}
