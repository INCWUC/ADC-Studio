///|
fn save_bibtex(rows : FixedArray[@literature.Article]) -> Unit {
  let base = if rows.length() == 1 { rows[0].doc.id } else { "NS-SAR" }
  @r.save_text(
    base + ".bib",
    @literature.bibtex(rows),
    "application/x-bibtex;charset=utf-8",
  )
}

///|
fn citation_csv(
  rows : FixedArray[@literature.Article],
  points : FixedArray[@literature.PointReference],
) -> Unit {
  let table : FixedArray[FixedArray[@report.Cell]] = FixedArray::makei(
    rows.length() + 1,
    fn(i) {
      if i == 0 {
        return [
          Text("编号"),
          Text("年份"),
          Text("文献类型"),
          Text("标题"),
          Text("作者"),
          Text("刊物或会议"),
          Text("卷"),
          Text("期"),
          Text("页码"),
          Text("DOI"),
          Text("来源链接"),
          Text("查阅版本"),
          Text("收录范围"),
          Text("架构线索"),
          Text("技术标签"),
          Text("阅读范围"),
          Text("中文要点"),
          Text("关联的 ADC Survey 工作点"),
        ]
      }
      let entry = rows[i - 1]
      let d = entry.doc
      let names = FixedArray::makei(entry.points.length(), fn(k) {
        points[entry.points[k]].label()
      })
      [
        Text(d.id),
        Numeric(d.year.to_double()),
        Text(d.kind),
        Text(d.title),
        Text(d.authors),
        Text(d.venue),
        Text(d.volume),
        Text(d.issue),
        Text(d.pages),
        Text(d.doi),
        Text(d.url),
        Text(d.copy),
        Text(d.scope),
        Text(d.architecture),
        Text(d.tags[:].join(" · ")),
        Text(d.reading),
        Text(d.contribution),
        Text(names[:].join(" | ")),
      ]
    },
  )
  csv_file("NS-SAR_publications.csv", table)
}

///|
fn article_url(url : String) -> @r.Props {
  attrs().set("href", url).set("rel", "noreferrer").set("target", "_blank")
}

///|
fn survey_links(
  entry : @literature.Article,
  points : FixedArray[@literature.PointReference],
  open : (Int32) -> Unit,
  detail : Bool,
) -> @r.Node {
  let links = FixedArray::makei(entry.points.length(), fn(i) {
    let n = entry.points[i]
    let point = points[n].label()
    let p = attrs().set("key", n).set("onClick", fn() { open(n) })
    if detail {
      h("button", p.set("className", "add-paper"), [
        glyph("Table2"),
        txt("查看性能表 · " + point),
      ])
    } else {
      h("button", p.set("title", point), [txt("性能表"), glyph("Table2")])
    }
  })
  @r.fragment(links)
}

///|
#export_name("citationDetail")
pub fn citation_detail(
  entry : @literature.Article,
  points : FixedArray[@literature.PointReference],
  open : (Int32) -> Unit,
) -> @r.Node {
  let d = entry.doc
  let source = research_link(
    d.url,
    if d.doi != "" {
      d.doi
    } else {
      "学位论文机构库"
    },
  )
  let summary = div("article-summary", [
    plain("strong", d.scope),
    if d.architecture != "" {
      plain("span", d.architecture)
    } else {
      @r.empty()
    },
    if d.contribution != "" {
      plain("p", d.contribution)
    } else {
      @r.empty()
    },
    if d.reading == "题录" {
      plain(
        "p", "仅核对题录。技术词来自题名，具体电路与指标请查原文。",
      )
    } else {
      @r.empty()
    },
  ])
  let links = if entry.points.length() > 0 {
    div("article-points", [survey_links(entry, points, open, true)])
  } else {
    @r.empty()
  }
  let copy = if d.copy != "" {
    h("a", article_url(d.copy).set("className", "button"), [
      glyph("FileText"),
      txt("查阅版本"),
      glyph("ExternalLink"),
    ])
  } else {
    @r.empty()
  }
  let actions = div("dialog-foot", [
    copy,
    toolbar_action("button", "Download", "BibTeX", fn() { save_bibtex([entry]) }),
    h("a", article_url(d.url).set("className", "button primary"), [
      txt("原文入口"),
      glyph("ExternalLink"),
    ]),
  ])
  div("paper-detail article-detail", [
    plain("h2", d.title),
    plain("p", d.authors.replace_all(old="; ", new=", ")),
    h("p", cls("article-ref"), [txt(d.reference())]),
    source,
    summary,
    links,
    actions,
  ])
}
