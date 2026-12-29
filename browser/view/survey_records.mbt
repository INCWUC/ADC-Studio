///|
/// Survey power and the optional HF/LF metrics are JSON numbers or null.
/// Normalize missing values at the browser boundary before comparisons.
#external
pub type SurveyValue

///|
extern "js" fn SurveyValue::value(self : SurveyValue) -> Double =
  #| n=>n??NaN

///|
extern "js" fn encoded_doi(s : String) -> String =
  #| s=>"https://doi.org/"+encodeURI(s)

///|
let survey_archive = "https://github.com/bmurmann/ADC-survey"

///|
let survey_labels : FixedArray[String] = [
  "会议与年份", "架构标签", "带宽 (fsnyq/2)", "采样速度", "OSR", "SNDR HF",
  "SNDR LF", "功耗", "Walden FoM", "Schreier FoM",
]

///|
fn Paper::display(p : Paper, k : Int32) -> String {
  fn db(v : Double) -> String {
    if v.is_finite() {
      quantity(v) + " dB"
    } else {
      "—"
    }
  }
  match k {
    0 => p.venue + " " + p.year.to_string() + " · " + p.id
    1 => if p.arch == "" { "—" } else { p.arch }
    2 => if p.bw > 0.0 { frequency(p.bw) } else { "—" }
    3 => if p.fs > 0.0 { @format.rate(p.fs) } else { "—" }
    4 => if p.osr.value() > 0.0 { compact(p.osr.value()) } else { "—" }
    5 => db(p.sndr.value())
    6 => db(p.lf.value())
    7 => @format.reading(p.power.value(), "power")
    8 =>
      if p.walden.value() > 0.0 {
        compact(p.walden.value()) + " fJ/step"
      } else {
        "—"
      }
    9 => if p.schreier.value() != 0.0 { db(p.schreier.value()) } else { "—" }
    _ => "—"
  }
}

///|
fn survey_csv(s : SurveySelection, papers : FixedArray[Paper]) -> Unit {
  let corrected = papers.iter().any(fn(p) { s.originals[p.index].doi != p.doi })
  let headers = [
    "Reference", "Year", "ID", "Paper", "Authors", "DOI", "Architecture", "fsnyq/2_Hz",
    "fs_Hz", "OSR", "SNDR_hf_dB", "SNDR_lf_dB", "Power_W", "Walden_fJ_per_step",
    "Schreier_dB", "Data source",
  ]
  if corrected {
    headers.push("Original DOI (when different)")
  }
  let source = "B. Murmann, ADC Performance Survey 1997-2026, " + survey_archive
  let rows : FixedArray[FixedArray[@report.Cell]] = FixedArray::makei(
    papers.length() + 1,
    fn(i) {
      if i == 0 {
        return FixedArray::makei(headers.length(), fn(j) { Text(headers[j]) })
      }
      let p = papers[i - 1]
      let row : Array[@report.Cell] = [
        Text(p.venue),
        Numeric(p.year.to_double()),
        Text(p.id),
        Text(p.title),
        Text(p.authors),
        Text(p.doi),
        Text(p.arch),
        Numeric(p.bw),
        Numeric(p.fs),
        Numeric(p.osr.value()),
        Numeric(p.sndr.value()),
        Numeric(p.lf.value()),
        Numeric(p.power.value()),
        Numeric(p.walden.value()),
        Numeric(p.schreier.value()),
        Text(source),
      ]
      if corrected {
        row.push(
          if s.originals[p.index].doi != p.doi {
            Text(s.originals[p.index].doi)
          } else {
            Empty
          },
        )
      }
      FixedArray::from_array(row[:])
    },
  )
  csv_file("ADC_Survey_selection.csv", rows)
}

///|
fn research_link(url : String, name : String) -> @r.Node {
  h(
    "a",
    attrs().set("href", url).set("rel", "noreferrer").set("target", "_blank"),
    [txt(name + " "), glyph("ExternalLink")],
  )
}

///|
fn survey_credit(total : Int32) -> @r.Node {
  div("credit", [
    wrap("div", [
      glyph("BookOpen"),
      research_link(
        survey_archive, "B. Murmann, ADC Performance Survey 1997–2026",
      ),
    ]),
    plain(
      "p",
      "ISSCC 与 VLSI，修订版 2026-08-01。共 " +
      total.to_string() +
      " 条记录，可能包含同篇论文的不同工作点。带宽取 fsnyq / 2，HF、LF 分列。FoM 沿用原表 HF 字段，部分使用替代性能值。空值为未收录或无有效值。",
    ),
    plain(
      "p", "架构按原表标签筛选，混合架构可对应多个类型，每个工作点只计一次。SS 指单斜率，ΣΔ 包含 SDCT、SDSC 和 SDDT。 NS-SAR 由标题与架构字段辅助识别，可能包含使用此类量化器的设计。引用前请核对论文。",
    ),
  ])
}
