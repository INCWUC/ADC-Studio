///|
pub(all) struct OriginalRecord {
  doi : String
}

///|
pub(all) struct SurveySelection {
  originals : FixedArray[OriginalRecord]
  papers : FixedArray[Paper]
  selected : FixedArray[Int32]
  choose : (FixedArray[Int32]) -> Unit
  notify : (String) -> Unit
  detail : (Paper) -> Unit
}

///|
fn SurveySelection::toggle(self : SurveySelection, index : Int32) -> Unit {
  let next = @bench.toggle_case(self.selected, index, limit=4)
  if next.length() == self.selected.length() {
    (self.notify)("最多比较 4 条记录，请先移除一条")
  } else {
    (self.choose)(next)
  }
}

///|
fn SurveySelection::action(self : SurveySelection, p : Paper) -> @r.Node {
  let on = self.selected.iter().any(fn(i) { i == p.index })
  let name = (if on { "移除对比 " } else { "加入对比 " }) + p.title
  let key = cls(if on { "add-paper on" } else { "add-paper" })
    .set("aria-label", name)
    .set("onClick", fn() { self.toggle(p.index) })
  h("button", key, [
    glyph(if on { "Check" } else { "Plus" }),
    txt(if on { "已选" } else { "对比" }),
  ])
}

///|
fn empty_comparison() -> @r.Node {
  let cards = FixedArray::makei(2, fn(i) {
    let transform = if i == 1 {
      "translate(68 6) rotate(6 21 25)"
    } else {
      "translate(4 6) rotate(-6 21 25)"
    }
    let g = attrs()
      .set("key", i)
      .set("transform", transform)
      .set("stroke", if i == 1 { "var(--violet)" } else { "var(--blue)" })
    h("g", g, [
      box(
        42,
        50,
        attrs()
        .set("rx", 7)
        .set("fill", "var(--paper)")
        .set("strokeOpacity", ".5"),
      ),
      svg_path(
        "M10 12H21M10 21H32M10 29H32M10 37H25",
        attrs()
        .set("strokeWidth", 3.5)
        .set("strokeLinecap", "round")
        .set("opacity", ".32"),
      ),
    ])
  })
  let svg = h(
    "svg",
    attrs()
    .set("viewBox", "0 0 114 62")
    .set("aria-hidden", "true")
    .set("fill", "none"),
    [
      @r.fragment(cards),
      dot(57, 31, 14, attrs().set("fill", "var(--action)")),
      svg_path(
        "M50 28H64L60 24M64 34H50L54 38",
        attrs()
        .set("stroke", "white")
        .set("strokeWidth", 1.8)
        .set("strokeLinecap", "round")
        .set("strokeLinejoin", "round"),
      ),
    ],
  )
  div("compare-empty", [
    svg,
    wrap("div", [
      plain("strong", "添加文献进行对比"),
      plain(
        "p", "在下方选择 2 至 4 条记录，比较带宽、信噪失真比、功耗和能效。",
      ),
    ]),
  ])
}

///|
fn comparison_matrix(
  s : SurveySelection,
  records : FixedArray[Paper],
) -> @r.Node {
  let titles = FixedArray::makei(records.length() + 1, fn(i) {
    if i == 0 {
      return plain("th", "指标")
    }
    let p = records[i - 1]
    let remove = icon_button(
      "移除",
      glyph("X"),
      fn() { s.toggle(p.index) },
      "",
      false,
    )
    let title = attrs()
      .set("title", p.title)
      .set("onClick", fn() { (s.detail)(p) })
    h("th", attrs().set("key", p.index), [
      wrap("div", [plain("b", p.venue + " " + p.year.to_string()), remove]),
      h("button", title, [txt(p.title)]),
    ])
  })
  let rows = FixedArray::makei(survey_labels.length(), fn(k) {
    let cells = FixedArray::makei(records.length() + 1, fn(i) {
      if i == 0 {
        cell_text(survey_labels[k])
      } else {
        cell_text(records[i - 1].display(k))
      }
    })
    h("tr", attrs().set("key", k), cells)
  })
  div("scroll-table tabular", [
    h("table", cls("comparison"), [
      wrap("thead", [table_row(titles)]),
      wrap("tbody", rows),
    ]),
  ])
}

///|
#export_name("surveyCompare")
pub fn survey_compare(s : SurveySelection) -> @r.Node {
  let n = s.selected.length()
  let records = FixedArray::makei(n, fn(i) { s.papers[s.selected[i]] })
  let reset = cls("plain")
    .set("disabled", n == 0)
    .set("onClick", fn() { (s.choose)([]) })
  let download = cls("button sm")
    .set("disabled", n == 0)
    .set("onClick", fn() { survey_csv(s, records) })
  let actions = div("inline-actions", [
    h("button", reset, [glyph("Trash2"), txt("清空")]),
    h("button", download, [glyph("Download"), txt("导出对比")]),
  ])
  panel_view(
    "已选 " + n.to_string() + " / 4",
    [if n == 0 { empty_comparison() } else { comparison_matrix(s, records) }],
    mark="GitCompareArrows",
    action=actions,
  )
}

///|
#export_name("surveyDetail")
pub fn survey_detail(
  s : SurveySelection,
  p : Paper,
  article : () -> Unit,
  close : () -> Unit,
) -> @r.Node {
  let items = FixedArray::makei(survey_labels.length(), fn(i) {
    h("div", attrs().set("key", i), [
      plain("dt", survey_labels[i]),
      plain("dd", p.display(i)),
    ])
  })
  let link = if p.doi != "" {
    research_link(encoded_doi(p.doi), p.doi)
  } else {
    h("span", cls("small-note"), [
      txt("此条记录没有 DOI，可用完整标题检索。"),
    ])
  }
  let notice = if s.originals[p.index].doi != p.doi {
    h("p", cls("doi-notice"), [
      txt(
        "原表 DOI " +
        s.originals[p.index].doi +
        " 指向 ISSCC 2023 第 10.3 篇。此处按第 10.7 篇的题名与作者校正，导出时附原值。",
      ),
    ])
  } else {
    @r.empty()
  }
  let more = if p.article is Some(linked) {
    div("article-points", [
      toolbar_action(
        "add-paper",
        "BookOpen",
        "查看专题文献 · " + linked.id,
        fn() {
          article()
          close()
        },
      ),
    ])
  } else {
    @r.empty()
  }
  let actions = div("dialog-foot", [
    s.action(p),
    toolbar_action("button", "Download", "导出记录", fn() {
      survey_csv(s, [p])
    }),
    h(
      "a",
      cls("button primary").set("href", "#compare").set("onClick", close),
      [txt("查看对比"), glyph("ArrowRight")],
    ),
  ])
  div("paper-detail", [
    plain("h2", p.title),
    plain("p", p.authors),
    wrap("dl", items),
    link,
    notice,
    more,
    actions,
  ])
}
