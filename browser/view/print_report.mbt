///|
fn report_frames(a : Measurement) -> String {
  if a.segments.length() == 0 {
    return ""
  }
  let s = a.stability
  let head = "<h2>分段检查</h2><p>" +
    (a.segments.length() - s.incomplete).to_string() +
    " / " +
    a.segments.length().to_string() +
    " 段有效　·　SNDR 极差 " +
    quantity(s.sndr) +
    " dB　·　基波电平极差 " +
    quantity(s.level) +
    " dB</p>"
  let columns : FixedArray[String] = [
    "段", "起始样本", "起始时间 / s", "基波 / Hz", "电平 / dBFS", "SNDR / dB",
    "超量程点", "状态",
  ]
  let rows : FixedArray[FixedArray[String]] = FixedArray::makei(
    a.segments.length(),
    fn(i) {
      let r = a.segments[i]
      let status = if r.reason != "" {
        r.reason
      } else if r.clip > 0 {
        "超出满量程"
      } else if r.index == s.worst.unwrap_or(-1) {
        "最低 SNDR"
      } else {
        "正常"
      }
      [
        (r.index + 1).to_string(),
        r.start.to_string(),
        @format.precision(r.time, 8),
        quantity(r.freq, digits=4),
        quantity(r.level),
        quantity(r.sndr),
        r.clip.to_string(),
        status,
      ]
    },
  )
  head + "\n  " + @report.html_table("segments", columns, rows).unwrap()
}

///|
fn report_harmonics(a : Measurement) -> String {
  let columns : FixedArray[String] = [
    "阶次", "频率", "幅度 / dBFS", "相对基波 / dBc", "状态",
  ]
  let rows : FixedArray[FixedArray[String]] = FixedArray::makei(
    a.tones.length(),
    fn(i) {
      let t = a.tones[i]
      let resolved = @report.resolved(t)
      [
        t.order.to_string(),
        if t.empty {
          "—"
        } else {
          frequency(t.freq, digits=6)
        },
        if resolved {
          quantity(t.db)
        } else {
          "—"
        },
        if resolved && @report.resolved(a.tones[0]) {
          quantity(t.dbc)
        } else {
          "—"
        },
        @report.tone_status(t, false),
      ]
    },
  )
  "<h2>基波与谐波</h2>" +
  @report.html_table("harmonics", columns, rows).unwrap()
}

///|
fn report_spurs(a : Measurement) -> String {
  if a.spurs.length() == 0 {
    return ""
  }
  let columns : FixedArray[String] = ["排名", "频率", "Bin", "dBFS", "dBc"]
  let rows : FixedArray[FixedArray[String]] = FixedArray::makei(
    Int32::min(5, a.spurs.length()),
    fn(i) {
      let t = a.spurs[i]
      let label = "#" +
        (i + 1).to_string() +
        (if t.order > 0 { " H" + t.order.to_string() } else { "" })
      [
        label,
        frequency(t.freq, digits=5),
        t.bin.to_string(),
        quantity(t.db),
        quantity(t.dbc),
      ]
    },
  )
  "<h2>带内杂散</h2>" + @report.html_table("spurs", columns, rows).unwrap()
}

///|
fn report_chart(a : Measurement) -> String {
  let trace = @report.peak_hold(a.spectrum, 3000, -160.0)
  let n = trace.length()
  let svg = StringBuilder()
  svg.write_string(
    "<figure><div><svg role=\"img\" aria-label=\"单边输出频谱\" viewBox=\"0 0 1040 365\" font-size=\"12\" fill=\"#426283\">\n  ",
  )
  for k in 0..<=8 {
    let position = k.to_double() * 305.0 / 8.0
    svg.write_string(
      "<text x=\"2\" y=\"\{decimal(24.0+position)}\">\{-k*20}</text><path d=\"M55 \{decimal(20.0+position)}H1020\" stroke=\"#d9e4ed\"/>",
    )
  }
  svg.write_string("\n  ")
  for i in 0..<=5 {
    let anchor = if i == 5 {
      "end"
    } else if i == 0 {
      "start"
    } else {
      "middle"
    }
    let label = frequency((i * a.half).to_double() * a.df / 5.0, digits=4)
    svg.write_string(
      "<text text-anchor=\"\{anchor}\" x=\"\{55+i*193}\" y=\"351\">\{label}</text>",
    )
  }
  svg.write_string("\n  <path d=\"")
  for i in 0..<n {
    let x = 55.0 + i.to_double() / Int32::max(n - 1, 1).to_double() * 965.0
    let y = 20.0 + clamp(-trace[i], 0.0, 160.0) * 305.0 / 160.0
    svg.write_char(if i == 0 { 'M' } else { 'L' })
    svg.write_string(quantity(x))
    svg.write_char(' ')
    svg.write_string(quantity(y))
  }
  svg.write_string(
    "\" stroke=\"#2060eb\" stroke-width=\"1\" fill=\"none\"/></svg></div>\n  <small>纵轴 dBFS · 图示全奈奎斯特带宽，按显示列保留峰值。指标按所选分析带宽计算。</small></figure>",
  )
  svg.to_string()
}

///|
fn acquisition_table(io : ExportData) -> String {
  if io.source_format == "" {
    return ""
  }
  let s = StringBuilder()
  s.write_string("<h2>导入与取样</h2><table class=\"src\"><tbody>")
  for pair in (io.fields)() {
    if pair.length() != 2 {
      continue
    }
    s.write_string(
      "<tr><td>" +
      @report.html_escape(pair[0]) +
      "</td><td>" +
      @report.html_escape(pair[1]) +
      "</td></tr>",
    )
  }
  s.write_string("</tbody></table>")
  s.to_string()
}

///|
fn report_notes(io : ExportData) -> String {
  let a = io.a
  let notes : Array[String] = []
  for warning in io.notes {
    notes.push(@report.html_escape(warning))
  }
  for d in io.diagnostics {
    if d.level == "info" {
      notes.push(
        @report.html_escape(d.title + " · " + d.evidence + " " + d.action),
      )
    }
  }
  let slope = if a.reason == "" && a.slope.is_finite() {
    "<p>噪声谱斜率约 " +
    quantity(a.slope, digits=1) +
    " dB/dec，拟合范围 " +
    frequency(a.slopeLo) +
    " 至 " +
    frequency(a.slopeHi) +
    "。</p>"
  } else {
    ""
  }
  "<h2>FFT 智能诊断</h2><p>" +
  notes.join("<br>") +
  "</p>" +
  slope +
  "<small>满量程归一化峰值 1，分段去加权均值，基波按" +
  @report.html_escape(io.search_name) +
  "确定。除 DC 外再排除 \{a.dcBins} 个低频点，谱线积分半宽 ±\{a.radius} 个频点。带内噪声与失真按窗能量校正。THD 采用相对基波的 H2 至 H\{a.p.nh} 可分离带内分量。ENOB 未作输入幅度补偿。此报告用于快速分析，需结合真实测试条件复核。</small>"
}

///|
extern "js" fn printed_at() -> String =
  #| ()=>new Date().toLocaleString("zh-CN")

///|
#export_name("analysisReport")
pub fn analysis_report(io : ExportData) -> String {
  let a = io.a
  let p = a.p
  let name = @report.html_escape(
    if io.alias_name != "" {
      io.alias_name + " · " + io.name
    } else {
      io.name
    },
  )
  let demo = if io.synthetic { " · 合成示例" } else { "" }
  let header = "<!DOCTYPE html><html lang=\"zh-CN\"><meta charset=utf-8><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ADC Studio · " +
    name +
    "</title>"
  let style = "<style>\n  " + io.css + "  </style>"
  let bar = "<header>ADC Studio v" +
    @report.html_escape(io.version) +
    "　/　频谱分析<button onclick=\"print()\">打印 / 存为 PDF</button></header>"
  let title = "<h1>ADC 单音动态性能报告</h1><p>" +
    name +
    " " +
    demo +
    "　 " +
    @report.html_escape(printed_at()) +
    "</p>"
  let settings = "<p>采样率 " +
    frequency(p.fs, digits=6) +
    "　·　分析带宽 " +
    frequency(p.fs / p.osr / 2.0, digits=6) +
    "　·　OSR " +
    decimal(p.osr) +
    "　·　" +
    @report.html_escape(io.window_name) +
    " 窗　·　" +
    ticks_text(p.n) +
    " 点 × \{a.frames} 段　·　起点 \{p.start}</p>"
  let origin = if io.source_format == "" {
    ""
  } else {
    "<p>来源　" +
    @report.html_escape(io.source_format) +
    "　·　" +
    @report.html_escape(io.signal) +
    "</p>"
  }
  let metrics = StringBuilder()
  metrics.write_string("<section>")
  for label in io.metrics {
    metrics.write_string(
      "<article>" +
      @report.html_escape(label.label) +
      "<b>" +
      quantity(metric_value(a, label.id)) +
      " " +
      @report.html_escape(label.unit) +
      "</b></article>",
    )
  }
  metrics.write_string("</section>")
  let noise = "<p>带内积分噪声 " +
    quantity(a.noiseDb) +
    " dBFS　·　平均噪声谱密度 " +
    quantity(a.density) +
    " dBFS/Hz　·　等效噪声带宽 " +
    quantity(a.enbw, digits=4) +
    " bins</p>"
  [
    header,
    style,
    bar,
    title,
    settings,
    origin,
    metrics.to_string(),
    report_chart(a),
    noise,
    report_frames(a),
    report_harmonics(a),
    report_spurs(a),
    acquisition_table(io),
    report_notes(io) + "</html>",
  ].join("\n  ")
}
