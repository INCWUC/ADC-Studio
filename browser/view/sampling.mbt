///|
/// Include non-power-of-two records from the active FFT alongside the
/// standard lengths. The user's last choice may be another custom length.
fn sampling_sizes(current : Int32, source : Int32) -> FixedArray[OptionItem] {
  let sizes : Array[Int32] = []
  for i in 6..<=20 {
    sizes.push(1 << i)
  }
  for n in [current, source] {
    if !sizes.contains(n) {
      sizes.push(n)
    }
  }
  sizes.sort()
  FixedArray::makei(sizes.length(), fn(i) {
    let n = sizes[i]
    { value: n.to_string(), label: @format.thousands(n.to_double()), }
  })
}

///|
fn copy_frequency(frequency : Double, notify : (String) -> Unit) -> Unit {
  let text = @format.decimal(@format.significant(frequency, 14))
  @r.copy_text(text, fn(ok) {
    if ok {
      notify("频率已复制，单位 Hz")
    } else {
      @r.save_text(
        "frequency_Hz.txt",
        @format.decimal(frequency),
        "text/plain;charset=utf-8",
      )
      notify("无法访问剪贴板，已生成频率文件")
    }
  })
}

///|
fn coherent_table(
  plan : @design.Sampling,
  fs : Double,
  n : Int32,
  target : Double,
  notify : (String) -> Unit,
) -> @r.Node {
  let head : FixedArray[@r.Node] = [
    plain("th", "M"),
    plain("th", "输入频率 (Hz)"),
    plain("th", "偏差 (Hz)"),
    plain("th", "操作"),
  ]
  let rows = FixedArray::makei(plan.neighbors.length(), fn(i) {
    let k = plan.neighbors[i]
    let f = fs * k.to_double() / n.to_double()
    let copy = h(
      "button",
      attrs().set("onClick", fn() { copy_frequency(f, notify) }),
      [txt("复制")],
    )
    h("tr", cls(if k == plan.m { "selected-row" } else { "" }).set("key", k), [
      cell_text(k.to_string()),
      cell_text(@format.short(f, 7)),
      cell_text(@format.short(f - target, 4)),
      wrap("td", [copy]),
    ])
  })
  div("scroll-table tabular coherent", [table_body(head, rows)])
}

///|
#export_name("samplingPage")
pub fn sampling_page(
  initial_fs : Double,
  initial_size : Int32,
  initial_target : Double,
  notify : (String) -> Unit,
) -> @r.Node {
  let (fs, set_fs) = tool("co-fs", initial_fs)
  let (n, set_n) = tool("co-n", initial_size)
  let (target, set_target) = tool("co-input", initial_target)
  guard @design.coherent(fs, n, target) is Some(plan) else {
    return txt("相干采样参数无效")
  }
  let fin = plan.fin
  let summary = stats([
    reading("推荐输入频率", @format.short(fin / 1.0e3, 5), unit="kHz"),
    reading("互质周期数 M", @format.thousands(plan.m.to_double())),
    reading("频率分辨率", @format.hz(plan.df, 3)),
    reading("分析时长", @format.short(plan.time * 1.0e3, 5), unit="ms"),
  ])
  let warning = if target >= fs / 2.0 {
    div("hint warning", [
      glyph("AlertTriangle"),
      txt(
        "目标频率超出第一奈奎斯特区，已选择低于 Fs/2 的最近频点。",
      ),
    ])
  } else {
    @r.empty()
  }
  let formula = div("formula", [
    plain("span", "fᵢₙ = fₛ × M / N"),
    plain("b", @format.short(fin, 8) + " Hz"),
    toolbar_action("button sm", "Copy", "复制", fn() {
      copy_frequency(fin, notify)
    }),
  ])
  let details = "按周期数 M 与采样点数 N 的最大公约数为 1 筛选相干频点。仿真稳定后保留 " +
    @format.thousands(n.to_double()) +
    " 个等间隔样本，采样周期为 " +
    @format.short(1.0e9 / fs, 6) +
    " ns，不重复记录终点。启动时间另计。"
  let description = h(
    "p",
    cls("card-text").set("style", attrs().set("margin", "14px 0")),
    [txt(details)],
  )
  let download = csv_action("下载参数", "coherent.csv", fn() {
    [
      [
        Text("fs_Hz"),
        Text("N"),
        Text("m"),
        Text("fin_Hz"),
        Text("duration_s"),
        Text("step_s"),
      ],
      [
        Numeric(fs),
        Numeric(n.to_double()),
        Numeric(plan.m.to_double()),
        Numeric(fin),
        Numeric(plan.time),
        Numeric(1.0 / fs),
      ],
    ]
  })
  let setup = panel_view(
    "相干采样设置",
    [formula, description, coherent_table(plan, fs, n, target, notify)],
    mark="Crosshair",
    action=download,
  )
  let duration = (4.0 * fs / Double::max(fin, target)).ceil()
  let points = Int32::min(
    n,
    Double::max(32.0, Double::min(1024.0, duration)).to_int(),
  )
  fn signal(freq : Double) -> FixedArray[Double] {
    FixedArray::makei(points, fn(i) {
      @math.sin(i.to_double() * 2.0 * @math.PI * freq / fs)
    })
  }
  let preview = panel_view("采样点预览", [
    graph(
      [
        line_data("推荐频率", signal(fin)),
        line_data("目标频率", signal(target), color=series_color(3)),
      ],
      "样本序号",
      "归一化幅度",
      points=true,
    ),
  ])
  let select_n = choice(
    sampling_sizes(n, initial_size),
    n.to_string(),
    "采样点数",
    fn(s) { set_n(numeric_value(s).to_int()) },
    false,
  )
  let controls = panel_view(
    "输入参数",
    [
      setting(
        "采样频率",
        fs / 1.0e6,
        fn(v) { set_fs(v * 1.0e6) },
        unit="MHz",
        min=1.0e-9,
        max=1.0e8,
      ),
      input_group("采样点数 N", select_n),
      setting(
        "目标输入频率",
        @format.significant(target / 1.0e3, 10),
        fn(v) { set_target(v * 1.0e3) },
        unit="kHz",
        min=0,
      ),
      div("hint", [
        glyph("Info"),
        txt(
          "点击右上角恢复按钮可读取当前频谱参数。计算结果不会改变原数据的采样率。",
        ),
      ]),
    ],
    reset=fn() {
      set_fs(initial_fs)
      set_n(initial_size)
      set_target(initial_target)
    },
  )
  div("tool-layout", [
    div("tool-main", [summary, warning, setup, preview]),
    div("tool-controls", [controls]),
  ])
}
