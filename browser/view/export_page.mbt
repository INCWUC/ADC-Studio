///|
fn sample_preview(samples : FixedArray[Double]) -> @r.Node {
  let n = Int32::min(64, samples.length())
  let mut peak = 1.0e-12
  for i in 0..<n {
    peak = Double::max(peak, samples[i].abs())
  }
  let line = StringBuilder()
  for i in 0..<n {
    line.write_char(if i == 0 { 'M' } else { 'L' })
    line.write_string((i * 4).to_string())
    line.write_char(' ')
    line.write_string(@format.metric(23.0 - 19.0 * samples[i] / peak, 2))
  }
  let style = cls("sample-preview")
    .set("viewBox", "0 0 252 46")
    .set("role", "img")
    .set("aria-label", "前 " + n.to_string() + " 个采样点的相对幅度")
  h("svg", style, [
    svg_path(
      "M0 23H252",
      attrs()
      .set("stroke", "currentColor")
      .set("opacity", ".38")
      .set("strokeDasharray", "3 4"),
    ),
    svg_path(
      line.to_string(),
      attrs()
      .set("stroke", "currentColor")
      .set("strokeLinejoin", "round")
      .set("strokeLinecap", "round")
      .set("strokeWidth", 2)
      .set("fill", "none"),
    ),
  ])
}

///|
let formats : FixedArray[(String, String, String, String)] = [
  ("report", "分析报告", "HTML · 可打印为 PDF", "FileChartColumn"),
  (
    "data", "当前采样段", "CSV · 时间与归一化幅值", "FileSpreadsheet",
  ),
  ("stats", "动态指标", "CSV · 指标与配置", "FileSpreadsheet"),
  (
    "tones", "谐波详情", "CSV · 谐波、幅值与频率", "FileSpreadsheet",
  ),
  ("fft", "频谱数据", "CSV · 全部 FFT 频点", "FileSpreadsheet"),
  ("params", "分析设置", "JSON · 参数与诊断", "FileJson"),
  ("png", "深色频谱图", "PNG · 当前视图 3×", "FileImage"),
  ("paper", "白底频谱图", "SVG · 论文用矢量图", "FileImage"),
  ("svg", "深色频谱图", "SVG · 可编辑矢量图", "FileImage"),
  ("python", "Python", "读取采样段 CSV 绘图", "Code2"),
  ("matlab", "MATLAB", "读取采样段 CSV 绘图", "Code2"),
  ("verilog", "Verilog-A", "归一化基波正弦激励模板", "Braces"),
]

///|
#export_name("exportPage")
pub fn export_page(
  io : ExportData,
  window : String,
  plot : (String) -> Unit,
  notify : (String) -> Unit,
) -> @r.Node {
  let a = io.a
  let p = a.p
  let title = if io.alias_name != "" { io.alias_name } else { io.name }
  let summary = frequency(p.fs) +
    "　·　" +
    ticks_text(p.n) +
    " 点 × " +
    a.frames.to_string() +
    " 段　·　" +
    window
  let segments = if a.frames > 1 {
    let button = cls("button sm export-item")
      .set("title", "CSV · 各段时间与动态表现")
      .set("onClick", fn() {
        export_result(io, "frames")
        notify("已生成 分段检查")
      })
    h("button", button, [
      glyph("Layers"),
      txt("分段检查 · CSV"),
      glyph("Download"),
    ])
  } else {
    @r.empty()
  }
  let header = div("card export-source", [
    glyph("FileText"),
    div("export-name", [plain("b", title), plain("span", summary)]),
    sample_preview(a.x),
    div("lab-actions", [
      segments,
      h("a", cls("button sm").set("href", "#fft"), [
        glyph("SlidersHorizontal"),
        txt("调整设置"),
      ]),
    ]),
  ])
  let buttons = FixedArray::makei(formats.length(), fn(i) {
    let (kind, title, subtitle, mark) = formats[i]
    let file = match subtitle.split_once(" · ") {
      Some((fmt, _)) => fmt.to_owned()
      None => "code"
    }
    let blocked = kind == "verilog" && a.reason != ""
    fn run() -> Unit {
      if kind is ("png" | "svg" | "paper") {
        plot(kind)
        return
      }
      export_result(io, kind)
      notify("已生成 " + title)
    }
    let props = cls("card export-item")
      .set("key", kind)
      .set("data-format", file)
      .set("disabled", blocked)
      .set("onClick", run)
    if blocked {
      ignore(props.set("title", a.reason))
    }
    h("button", props, [
      glyph(mark),
      wrap("div", [plain("h4", title), plain("p", subtitle)]),
      glyph("Download"),
    ])
  })
  let spectrum : SpectrumInput = {
    a,
    overlay: [],
    comparison: "",
    overlay_peak: -@double.infinity,
    theory: false,
    multi: None,
    markers: true,
    floor: false,
    band: false,
    id: "export",
    focus: None,
    depth: 160.0,
    download: fn() { plot("png") },
  }
  div("stack", [
    header,
    div("exports", buttons),
    plain_note(
      "在下方图中缩放后可导出局部频谱。Python 和 MATLAB 绘图脚本需配合同一分析设置下的「当前采样段」文件。Verilog-A 仅生成单音测试激励，不含 ADC 电路模型。",
    ),
    @r.render(interactive_spectrum, spectrum),
  ])
}
