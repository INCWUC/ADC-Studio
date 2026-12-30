///|
pub(all) struct LibraryInput {
  catalog : @literature.Catalog
  points : FixedArray[@literature.PointReference]
  results : FixedArray[@literature.Article]
  show : (@literature.Article) -> Unit
  openPoint : (Int32) -> Unit
  page : Int32
  flip : (Int32) -> Unit
  clear : () -> Unit
}

///|
fn article_row(io : LibraryInput, entry : @literature.Article) -> @r.Node {
  let d = entry.doc
  let source = div("article-source", [
    plain("b", d.year.to_string()),
    h("span", attrs().set("title", d.venue), [
      txt(if d.short.length() > 19 { d.kind } else { d.short }),
    ]),
  ])
  let author = match d.authors.split_once(";") {
    Some((first, _)) => first.to_owned() + " 等"
    None => d.authors
  }
  let tags = FixedArray::makei(d.tags.length(), fn(i) {
    h("span", cls("article-tag").set("key", i), [txt(d.tags[i])])
  })
  let byline = div("article-byline", [
    plain("span", author),
    plain("span", d.id),
    plain("span", d.scope),
    plain("span", d.reading),
    @r.fragment(tags),
  ])
  let body = div("article-body", [
    toolbar_action("paper-title", "", d.title, fn() { (io.show)(entry) }),
    byline,
    if d.contribution != "" {
      h("p", attrs().set("title", d.contribution), [txt(d.contribution)])
    } else {
      @r.empty()
    },
  ])
  let doi = d.doi != ""
  let primary = article_url(d.url).set(
    "title",
    if doi {
      d.doi
    } else {
      d.venue
    },
  )
  let links = div("article-links", [
    h("a", primary, [
      txt(if doi { "DOI" } else { "机构库" }),
      glyph("ExternalLink"),
    ]),
    if d.copy == "" {
      @r.empty()
    } else {
      h(
        "a",
        article_url(d.copy).set("title", "打开研究时查阅的版本"),
        [txt("查阅版"), glyph("FileText")],
      )
    },
    survey_links(entry, io.points, io.openPoint, false),
  ])
  h("article", cls("article-row").set("key", d.id), [source, body, links])
}

///|
fn article_controls(
  catalog : @literature.Catalog,
  f : @literature.LibraryFilter,
  change : (@literature.LibraryFilter) -> Unit,
  reset : () -> Unit,
  count : Int32,
) -> @r.Node {
  let scopes = [
    ("", "全部范围"),
    ("核心候选", "核心候选"),
    ("综述与方法", "综述与方法"),
    ("相关", "相关"),
    ("基础", "基础"),
  ]
  let venue_items = FixedArray::makei(catalog.venues.length() + 1, fn(i) {
    if i == 0 {
      return ("", "全部出处")
    }
    let v = catalog.venues[i - 1]
    (v, v)
  })
  let years = FixedArray::makei(catalog.years.length() + 1, fn(i) {
    if i == 0 {
      return ("0", "全部年份")
    }
    let y = catalog.years[i - 1].to_string()
    (y, y)
  })
  let select = div("inline-actions article-actions", [
    selector("收录范围", FixedArray::from_array(scopes[:]), f.scope, fn(
      scope,
    ) {
      change({ ..f, scope, })
    }),
    selector("期刊、会议或机构", venue_items, f.venue, fn(venue) {
      change({ ..f, venue, })
    }),
    selector("出版年份", years, f.year.to_string(), fn(y) {
      change({ ..f, year: numeric_value(y).to_int(), })
    }),
    selector(
      "阅读与来源",
      [
        ("", "全部资料"),
        ("new", "原表未收录"),
        ("note", "有中文要点"),
        ("full", "全文精读或选读"),
        ("abstract", "依据摘要"),
        ("meta", "仅题录"),
        ("copy", "有查阅链接"),
        ("point", "已关联性能表"),
      ],
      f.content,
      fn(content) { change({ ..f, content, }) },
    ),
    toolbar_action("plain", "", "重置", reset),
  ])
  let title = h("h3", attrs().set("aria-live", "polite"), [
    glyph("BookOpen"),
    txt("专题文献 "),
    plain("span", count.to_string() + " 篇"),
  ])
  div("inline-actions", [title, select])
}

///|
fn article_tools(
  io : LibraryInput,
  rows : FixedArray[@literature.Article],
  f : @literature.LibraryFilter,
  change : (@literature.LibraryFilter) -> Unit,
) -> @r.Node {
  let terms = [
    "EF", "CIFF", "无源", "MES", "kT/C", "MASH", "流水线", "时间交织",
  ]
  let buttons = FixedArray::makei(terms.length(), fn(i) {
    let t = terms[i]
    let active = f.topic == t
    let p = attrs()
      .set("key", t)
      .set("aria-pressed", active)
      .set("onClick", fn() {
        change({ ..f, topic: if active { "" } else { t }, })
      })
    h("button", p, [txt(t)])
  })
  fn action(label : String, run : () -> Unit) -> @r.Node {
    let p = cls("plain")
      .set("title", "导出全部筛选结果")
      .set("disabled", rows.length() == 0)
      .set("onClick", run)
    h("button", p, [glyph("Download"), txt(label)])
  }
  div("article-toolbar", [
    h(
      "div",
      cls("article-topics").set("aria-label", "技术关键词"),
      buttons,
    ),
    div("inline-actions", [
      action("导出 BibTeX", fn() { save_bibtex(rows) }),
      action("导出 CSV", fn() { citation_csv(rows, io.points) }),
    ]),
  ])
}

///|
#export_name("articleList")
pub fn article_list(io : LibraryInput) -> @r.Node {
  let initial : @literature.LibraryFilter = {
    scope: "",
    year: 0,
    content: "",
    topic: "",
    venue: "",
  }
  let (filters, set) = tool("library-nssar-filters", initial)
  let article_ref = @r.element_ref()
  fn change(next : @literature.LibraryFilter) -> Unit {
    set(next)
    (io.flip)(1)
  }
  fn reset() -> Unit {
    change(initial)
    (io.clear)()
  }
  let rows = @r.memo_all([@r.dep(io.results), @r.dep(filters)], fn() {
    let matches = @literature.matcher(filters.topic.to_lower())
    let list = io.results
      .iter()
      .filter(fn(entry) { filters.matches(entry, matches) })
      .to_array()
    FixedArray::from_array(list[:])
  })
  let n = rows.length()
  let size = 10
  let page = Int32::max(1, Int32::min((n + size - 1) / size, io.page))
  let start = (page - 1) * size
  let list = FixedArray::makei(Int32::min(size, n - start), fn(i) {
    article_row(io, rows[start + i])
  })
  let empty = if n == 0 {
    div("no-results", [
      txt("没有匹配的专题文献。"),
      toolbar_action("plain", "", "清除筛选条件", reset),
    ])
  } else {
    @r.empty()
  }
  let pager = survey_pager(page, n, size, fn(next) {
    (io.flip)(next)
    article_ref.current.reveal_top()
  })
  let table = h(
    "section",
    cls("card paper-list article-list").set("ref", article_ref),
    [
      article_controls(io.catalog, filters, change, reset, n),
      article_tools(io, rows, filters, change),
      @r.fragment(list),
      empty,
      pager,
    ],
  )
  let credit = div("credit", [
    plain(
      "p",
      "专题按出版物计数，会议版与期刊版分列。" +
      io.catalog.articles.length().to_string() +
      " 篇中有 " +
      io.catalog.linked.to_string() +
      " 篇与 ADC 性能表关联。技术词用于检索，可能涉及文中对照方案。",
    ),
    plain(
      "p", "题录来自 Crossref、OpenAlex、出版社和高校机构库。中文要点依据标注的阅读范围整理。查阅版可能为作者稿，引用时请核对正式版本。",
    ),
  ])
  @r.fragment([table, credit])
}
