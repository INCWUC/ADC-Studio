///|
fn print_options(
  o : @figure.Style,
  fs : Double,
  apply : (@figure.Style) -> Unit,
  reset : () -> Unit,
  jump : () -> Unit,
) -> @r.Node {
  fn field(
    label : String,
    value : Double,
    change : (Double) -> Unit,
    low : Double,
    high : Double,
    unit : String,
    scale : Double,
  ) -> @r.Node {
    setting(
      label,
      @format.significant(value / scale, 12),
      fn(v) { change(v * scale) },
      min=low,
      max=high,
      unit~,
    )
  }
  let (factor, unit) = if fs >= 2.0e6 {
    (1.0e6, "MHz")
  } else if fs >= 2.0e3 {
    (1.0e3, "kHz")
  } else {
    (1.0, "Hz")
  }
  fn x_field(label : String, v : Double, change : (Double) -> Unit) -> @r.Node {
    field(label, v, change, 0, fs / 2.0 / factor, unit, factor)
  }
  let mode = segments(
    [("color", "彩色"), ("bw", "黑白线型")],
    if o.mono {
      "bw"
    } else {
      "color"
    },
    fn(mode) { apply({ ..o, mono: mode == "bw", }) },
  )
  let sizing = div("lab-actions", [
    toolbar_action("button sm", "", "IEEE 单栏", fn() {
      apply({ ..o, width: 88.9, height: 60, font: 8, line: 0.48, })
    }),
    toolbar_action("button sm", "", "IEEE 双栏", fn() {
      apply({ ..o, width: 181, height: 85, font: 9, line: 0.55, })
    }),
  ])
  let type_size = div("lab-fields", [
    field(
      "图宽",
      o.width,
      fn(width) { apply({ ..o, width, }) },
      70,
      220,
      "mm",
      1,
    ),
    field(
      "图高",
      o.height,
      fn(height) { apply({ ..o, height, }) },
      42,
      160,
      "mm",
      1,
    ),
    field("字号", o.font, fn(font) { apply({ ..o, font, }) }, 6, 14, "pt", 1),
    field(
      "线宽",
      o.line,
      fn(line) { apply({ ..o, line, }) },
      0.15,
      2.5,
      "pt",
      1,
    ),
  ])
  let spectrum = segments(
    [("amp", "幅度"), ("psd", "功率谱密度")],
    if o.psd {
      "psd"
    } else {
      "amp"
    },
    fn(key) {
      let psd = key == "psd"
      apply({ ..o, psd, low: if psd { -200.0 } else { -160.0 }, })
    },
  )
  let limits = div("lab-fields", [
    x_field("起始频率", o.left, fn(left) { apply({ ..o, left, }) }),
    x_field("终止频率", o.right, fn(right) { apply({ ..o, right, }) }),
    field(
      "纵轴下限",
      o.low,
      fn(low) { apply({ ..o, low, }) },
      -320,
      80,
      "dB",
      1,
    ),
    field(
      "纵轴上限",
      o.high,
      fn(high) { apply({ ..o, high, }) },
      -300,
      100,
      "dB",
      1,
    ),
  ])
  let options = div("lab-options", [
    toggle("自动标注谱线", o.marks, fn(marks) { apply({ ..o, marks, }) }),
    toggle("辅助网格", o.grid, fn(grid) { apply({ ..o, grid, }) }),
    toggle("对数频率轴", o.log, fn(log) { apply({ ..o, log, }) }),
    toggle("带内局部放大", o.zoom, fn(zoom) {
      apply({ ..o, zoom, left: 0, })
    }),
    if o.zoom {
      x_field("放大截止频率", o.zoomEnd, fn(zoomEnd) {
        apply({ ..o, zoomEnd, })
      })
    } else {
      @r.empty()
    },
  ])
  panel_view(
    "图稿设置",
    [
      mode,
      sizing,
      type_size,
      spectrum,
      limits,
      options,
      toolbar_action(
        "button sm jump-paper", "FileImage", "返回图稿预览", jump,
      ),
    ],
    mark="SlidersHorizontal",
    extra="lab-controls",
    reset~,
  )
}

///|
/// Bound aliases to the printable character set used by Times-Roman.
fn legend_input(value : String) -> String {
  let b = StringBuilder()
  let mut n = 0
  for c in value {
    if c.to_int() >= 32 && c.to_int() <= 126 {
      b.write_char(c)
      n += 1
      if n >= 9 {
        break
      }
    }
  }
  b.to_string()
}

///|
/// An unset slot can be an array hole, or null after project restore.
extern "js" fn saved_ink(colors : FixedArray[String?], i : Int32) -> String =
  #| (colors,i)=>colors[i]??""

///|
fn journal_legend(
  traces : FixedArray[PrintTrace],
  names : FixedArray[String],
  rename : (FixedArray[String]) -> Unit,
  colors : FixedArray[String?],
  set_colors : (FixedArray[String?]) -> Unit,
  mono : Bool,
) -> @r.Node {
  let palette = @figure.palette()
  let items = FixedArray::makei(traces.length(), fn(i) {
    let t = traces[i]
    let ink = saved_ink(colors, i)
    let value = if mono {
      "#171c27"
    } else if ink == "" {
      palette[i]
    } else {
      ink
    }
    let pos = (i + 1).to_string()
    let color = attrs()
      .set("type", "color")
      .set("aria-label", "曲线颜色 " + pos)
      .set("title", "选择曲线颜色")
      .set("disabled", mono)
      .set("value", value)
      .set("onChange", fn(e : @r.Event) {
        let next = FixedArray::makei(Int32::max(colors.length(), i + 1), fn(k) {
          if k == i {
            Some(e.value())
          } else if k < colors.length() {
            colors[k]
          } else {
            None
          }
        })
        set_colors(next)
      })
    let description = wrap("div", [
      plain("strong", t.name),
      plain("small", "SNDR " + quantity(t.sndr) + " dB"),
    ])
    let input = if traces.length() > 1 {
      let props = attrs()
        .set("aria-label", "图例 " + pos)
        .set("maxLength", 9)
        .set("value", names[i])
        .set("onChange", fn(e : @r.Event) {
          let next = names.copy()
          next[i] = legend_input(e.value())
          rename(next)
        })
      h("input", props, [])
    } else {
      @r.empty()
    }
    h("div", cls("trace-key").set("key", i), [
      h("input", color, []),
      description,
      input,
    ])
  })
  panel_view(
    "曲线与图例",
    [
      @r.fragment(items),
      note(
        "多曲线图例支持 9 个英文字符。SVG 使用 Times New Roman 或系统衬线字体，PDF 使用标准 Times-Roman。",
      ),
    ],
    mark="Layers",
    extra="paper-legend",
  )
}
