///|
fn product_csv(a : Measurement, r : @dsp.Multitone, name : String) -> Unit {
  let rows : Array[FixedArray[@report.Cell]] = []
  rows.push([
    Text("line"),
    Text("type"),
    Text("frequency_Hz"),
    Text("bin"),
    Text("level_dBFS"),
    Text("relative_to_strongest_dBc"),
    Text("status"),
    Text("raw_band_dBFS"),
    Text("above_local_background_dB"),
  ])
  for v in r.products {
    let raw = if v.power > 1.0e-28 {
      @report.Numeric(@dsp.power_db(v.power))
    } else {
      @report.Empty
    }
    rows.push([
      Text(v.label),
      Text(v.kind),
      Numeric(v.frequency),
      Numeric(v.bin.to_double()),
      Numeric(v.db),
      Numeric(v.dbc),
      Text(v.status),
      raw,
      Numeric(v.margin),
    ])
  }
  rows.push([])
  rows.push([Text("metric"), Text("value"), Text("unit")])
  fn item(title : String, v : Double, unit : String) -> Unit {
    rows.push([Text(title), Numeric(v), Text(unit)])
  }
  item("SNDR", r.sndr, "dB")
  item("SFDR", r.sfdr, "dBc")
  item("IMD2", r.imd2, "dBc")
  item("IMD3", r.imd3, "dBc")
  item("sum_carriers", @dsp.power_db(r.total), "dBFS")
  item(
    "largest_spur",
    if r.spurBin > 0 {
      a.df * r.spurBin.to_double()
    } else {
      @double.not_a_number
    },
    "Hz",
  )
  item("band_start", r.lo.to_double() * a.df, "Hz")
  item("band_end", r.hi.to_double() * a.df, "Hz")
  item("radius", r.w.to_double(), "bin")
  item("FFT_length", a.p.n.to_double(), "")
  item("sample_rate", a.p.fs, "Hz")
  rows.push([Text("window"), Text(a.p.win), Text("")])
  item("frames", a.frames.to_double(), "")
  csv_file(name + "_tones.csv", FixedArray::from_array(rows[:]))
}

///|
fn carriers(
  a : Measurement,
  plan : @dsp.TonePlan,
  r : @dsp.Multitone?,
) -> FixedArray[Double] {
  FixedArray::makei(plan.count, fn(i) {
    if r is Some(result) && i < result.freq.length() {
      result.freq[i]
    } else if i < plan.frequencies.length() {
      plan.frequencies[i]
    } else if i == 0 {
      a.tones[0].freq
    } else {
      0.0
    }
  })
}

///|
fn tone_stats(a : Measurement, r : @dsp.Multitone, count : Int32) -> @r.Node {
  let one = count == 1
  stats([
    reading("合计 SNDR", quantity(r.sndr), unit="dB"),
    reading("SFDR", quantity(r.sfdr), unit="dBc"),
    if one {
      reading("载波电平", quantity(r.reference), unit="dBFS")
    } else {
      reading("近端 IMD3", quantity(r.imd3), unit="dBc")
    },
    if one {
      reading(
        "最大杂散",
        if r.spurBin != 0 {
          frequency(r.spurBin.to_double() * a.df)
        } else {
          "—"
        },
      )
    } else {
      reading("合计 IMD2", quantity(r.imd2), unit="dBc")
    },
  ])
}

///|
fn headers(names : FixedArray[String]) -> FixedArray[@r.Node] {
  FixedArray::makei(names.length(), fn(i) { plain("th", names[i]) })
}

///|
fn product_table(
  r : @dsp.Multitone,
  group : String,
  view : (String) -> Unit,
  focus : (Focus) -> Unit,
) -> @r.Node {
  let rows : Array[@r.Node] = []
  let mut weak = false
  for v in r.products {
    let issue = v.status != "" && v.status != "带外"
    let key = v.kind == "F" || v.kind == "IM2" || v.kind == "IM3"
    if (group == "key" && !key) || (group == "issue" && !issue) {
      continue
    }
    if v.status == "接近背景" || v.status == "邻域不足" {
      weak = true
    }
    let link = toolbar_action("plain", "", v.bin.to_string(), fn() {
      focus({ bin: v.bin, title: v.label, })
    })
    let state = if v.status != "" {
      v.status
    } else if !v.db.is_finite() {
      "无能量"
    } else if v.kind == "F" {
      "载波"
    } else {
      "已积分"
    }
    rows.push(
      h("tr", attrs().set("key", v.label), [
        cell_text(v.label),
        labeled_cell("折叠频率", frequency(v.frequency, digits=6)),
        h("td", attrs().set("data-label", "频点"), [link]),
        labeled_cell("幅度 dBFS", quantity(v.db, digits=3)),
        labeled_cell("相对 dBc", quantity(v.dbc, digits=3)),
        h("td", cls(if issue { "sar-bad" } else { "" }).set("data-end", ""), [
          txt(state),
        ]),
      ]),
    )
  }
  let columns = headers([
    "分量", "折叠频率", "频点", "dBFS", "dBc", "状态",
  ])
  let filter = segments(
    [
      ("key", "载波与互调"),
      ("all", "全部谱线"),
      ("issue", "未分离"),
    ],
    group,
    view,
    small=true,
  )
  panel_view(
    "测量明细",
    [
      div("scroll-table readings pairs", [
        table_body(columns, FixedArray::from_array(rows[:])),
        if rows.is_empty() {
          note("没有符合筛选的谱线。")
        } else {
          @r.empty()
        },
      ]),
      note(
        "点击频点定位谱线。每行 dBc 相对最强载波。产物按折叠位置积分，可能包含同频杂散。重叠或越界时无法单独计量。",
      ),
      if weak {
        note(
          "产物功率比相同宽度的邻域背景高不到 6 dB，或背景不足 12 个频点时，暂不计入 IMD。这是经验筛选，CSV 保留原始积分值与背景差。",
        )
      } else {
        @r.empty()
      },
    ],
    extra="lab-table tone-list",
    action=filter,
  )
}

///|
fn tone_controls(
  a : Measurement,
  p : @dsp.TonePlan,
  r : @dsp.Multitone?,
  unit : String,
  units : (String) -> Unit,
  patch : (@dsp.TonePlan) -> Unit,
  reset : () -> Unit,
) -> @r.Node {
  let nyquist = a.p.fs / 2.0
  let freqs = carriers(a, p, r)
  let frequencies = if p.auto {
    let readings = match r {
      None => @r.empty()
      Some(v) =>
        div(
          "ns-target",
          FixedArray::makei(v.freq.length(), fn(i) {
            h("span", attrs().set("key", i), [
              txt("F" + (i + 1).to_string() + " "),
              plain("b", frequency(v.freq[i], digits=6)),
            ])
          }),
        )
    }
    @r.fragment([
      readings,
      note(
        "在积分区间查找相距足够远、峰值距最强峰 30 dB 以内的候选。请确认其对应真实激励，强谐波也可能入选。",
      ),
    ])
  } else {
    let boxes = FixedArray::makei(freqs.length(), fn(i) {
      let label = "载波 F" + (i + 1).to_string()
      fn change(x : Double) -> Unit {
        patch({ ..p, frequencies: adjust(freqs, i, x), })
      }
      if unit == "Hz" {
        setting(
          label,
          @format.significant(freqs[i], 12),
          change,
          unit~,
          min=0,
          max=nyquist,
        )
      } else {
        let value = numeric_value(compact(freqs[i] / a.df, digits=7))
        setting(
          label,
          value,
          fn(v) { change(Double::min(nyquist, v * a.df)) },
          unit~,
          min=0,
          max=a.half.to_double(),
        )
      }
    })
    @r.fragment([
      segments(
        [("Hz", "按频率"), ("Bin", "按频点")],
        unit,
        units,
        small=true,
      ),
      @r.fragment(boxes),
      note(
        "按频率由低到高填写。可用小数频点标记非相干载波。",
      ),
    ])
  }
  let counts = FixedArray::makei(8, fn(i) {
    let key = (i + 1).to_string()
    (
      key,
      if i == 0 {
        "单音 · 带通"
      } else if i == 1 {
        "双音 · IMD"
      } else {
        key + " 音"
      },
    )
  })
  let count = dropdown("载波数量", counts, p.count.to_string(), fn(v) {
    patch({ ..p, count: numeric_value(v).to_int(), })
  })
  let auto = segments(
    [("auto", "自动识别"), ("manual", "手动指定")],
    if p.auto {
      "auto"
    } else {
      "manual"
    },
    fn(v) {
      patch({
        ..p,
        auto: v == "auto",
        frequencies: if p.auto {
          freqs
        } else {
          p.frequencies
        },
      })
    },
  )
  let band = dropdown(
    "积分范围",
    [
      ("nyquist", "全奈奎斯特区间"),
      ("fft", "沿用 FFT 带宽"),
      ("custom", "自定义带通"),
    ],
    p.band,
    fn(band) {
      patch({ ..p, band, high: if p.high == 0.0 { nyquist } else { p.high }, })
    },
  )
  let edges = if p.band == "custom" {
    @r.fragment([
      setting(
        "下限频率",
        @format.significant(p.low, 12),
        fn(low) { patch({ ..p, low, }) },
        unit="Hz",
        min=0,
        max=nyquist,
      ),
      setting(
        "上限频率",
        @format.significant(p.high, 12),
        fn(high) { patch({ ..p, high, }) },
        unit="Hz",
        min=0,
        max=nyquist,
      ),
    ])
  } else {
    @r.empty()
  }
  let use_default = p.radius == -1
  let width = if use_default {
    @r.empty()
  } else {
    setting(
      "积分半宽",
      p.radius.to_double(),
      fn(v) { patch({ ..p, radius: v.to_int(), }) },
      min=0,
      max=64,
      step="1",
      unit="Bin",
    )
  }
  panel_view(
    "载波设置",
    [
      count,
      auto,
      frequencies,
      band,
      edges,
      toggle("沿用谱线积分半宽", use_default, fn(enabled) {
        patch({ ..p, radius: if enabled { -1 } else { a.radius }, })
      }),
      width,
      h("a", cls("plain").set("href", "#fft"), [
        txt("设置窗、点数与分段平均 "),
        glyph("ArrowRight"),
      ]),
    ],
    extra="lab-controls",
    reset~,
  )
}

///|
fn tone_detail(
  a : Measurement,
  r : @dsp.Multitone,
  band : Bool,
  zoom : (Bool) -> Unit,
  group : String,
  view : (String) -> Unit,
  locate : (Focus?) -> Unit,
) -> @r.Node {
  let lo = frequency(a.df * r.lo.to_double())
  let hi = frequency(a.df * r.hi.to_double())
  let bar = div("card studio-actions", [
    toggle("仅看积分区间", band, zoom),
    plain("span", lo + " – " + hi + " · ±" + r.w.to_string() + " Bin"),
    plain("span", "总载波 " + quantity(@dsp.power_db(r.total)) + " dBFS"),
  ])
  let detail = product_table(r, group, view, fn(focus) {
    if focus.bin < r.lo || focus.bin > r.hi {
      zoom(false)
    }
    locate(Some(focus))
  })
  let hint = "SNDR 使用载波功率之和除以剩余带内功率。SFDR 以最强载波为基准。IMD2 合并两两和频与差频，IMD3 合并两两 2Fᵢ − Fⱼ，均相对全部载波功率。对应分量不全时显示横线。"
  @r.fragment([bar, detail, div("hint", [glyph("Info"), plain("span", hint)])])
}

///|
#export_name("tonesPage")
pub fn tones_page(
  a : Measurement,
  name : String,
  defaults : @dsp.TonePlan,
  example : () -> Unit,
  draw : (@dsp.Multitone?, Bool, Focus?) -> @r.Node,
) -> @r.Node {
  let (p, update) = tool("tone-plan", defaults)
  let (group, view) = @r.use_state("key")
  let (band, zoom) = @r.use_state(false)
  let blank : Focus? = None
  let (focus, locate) = @r.use_state(blank)
  let (unit, units) = @r.use_state("Hz")
  fn patch(next : @dsp.TonePlan) -> Unit {
    update(next)
    locate(None)
  }
  fn reset() -> Unit {
    patch(defaults)
    view("key")
    zoom(false)
  }
  let attempt = @r.memo_all([@r.dep(a), @r.dep(p)], fn() {
    let b = @dsp.tone_bounds(a.df, a.dcBins, a.last, a.half, a.radius, p)
    @dsp.measure_tones(a.power, a.p.fs, a.p.n, a.p.win, b, p)
  })
  let result = match attempt {
    Ok(v) => Some(v)
    Err(_) => None
  }
  let info = frequency(a.p.fs) +
    " · " +
    ticks_text(a.p.n) +
    " 点 · " +
    a.p.win
  let subtitle = "分辨率 " +
    frequency(a.df, digits=5) +
    " · " +
    a.frames.to_string() +
    " 段平均 · 已排除直流及 " +
    a.dcBins.to_string() +
    " 个低频点"
  let demo = toolbar_action("button sm", "", "载入双音示例", fn() {
    reset()
    example()
  })
  let properties = cls("button sm primary")
    .set("disabled", result is None)
    .set("onClick", fn() { if result is Some(v) { product_csv(a, v, name) } })
  let header = div("card lab-bar", [
    div("lab-source", [
      h("span", cls("lab-icon"), [glyph("AudioLines")]),
      wrap("div", [plain("strong", info), plain("small", subtitle)]),
    ]),
    div("lab-actions", [
      demo,
      h("button", properties, [glyph("Download"), txt("多音结果")]),
    ]),
  ])
  let summary = match attempt {
    Ok(v) => tone_stats(a, v, p.count)
    Err(msg) =>
      h("div", cls("hint warning").set("role", "alert"), [
        glyph("AlertTriangle"),
        txt(msg),
      ])
  }
  let warn = if result is Some(v) && v.weak {
    div("hint warning", [
      glyph("AlertTriangle"),
      txt(
        "至少一个候选载波接近平均背景电平。请核对激励和频率，当前结果仅供排查。",
      ),
    ])
  } else {
    @r.empty()
  }
  let graph = draw(result, result is Some(_) && band, focus)
  let below = match result {
    Some(v) => tone_detail(a, v, band, zoom, group, view, locate)
    None => @r.empty()
  }
  let controls = tone_controls(a, p, result, unit, units, patch, reset)
  div("lab sar-lab", [
    header,
    div("tool-layout", [
      div("tool-main", [summary, warn, graph, below]),
      div("tool-controls", [controls]),
    ]),
  ])
}
