///|
pub(all) struct SurveyTable {
  list : FixedArray[Paper]
  choice : SurveySelection
  active : FixedArray[String]
  families : FixedArray[Family]
  design : @bench.DesignPoint?
  nearby : Bool
  page : Int32
  flip : (Int32) -> Unit
  sort : String
  order : (String) -> Unit
  reset : () -> Unit
}

///|
fn survey_tag(t : SurveyTable, p : Paper) -> @r.Node {
  let mut family = p.tags[0]
  for v in p.tags {
    if t.active.iter().any(fn(k) { k == v }) {
      family = v
      break
    }
  }
  let mut ink = "var(--quiet)"
  for item in t.families {
    if item.name == family {
      ink = item.ink
      break
    }
  }
  let others = p.tags.iter().filter(fn(v) { v != family }).to_array()
  let chip = h("div", cls("arch-tag").set("title", p.arch), [
    h("i", attrs().set("style", attrs().set("background", ink)), []),
    txt(family),
  ])
  let more = if others.length() > 0 {
    h("small", cls("arch-more"), [txt(others.join(" · "))])
  } else {
    @r.empty()
  }
  wrap("td", [chip, more])
}

///|
fn survey_row(t : SurveyTable, p : Paper) -> @r.Node {
  let title = toolbar_action("paper-title", "", p.title, fn() {
    (t.choice.detail)(p)
  })
  let author = match p.authors.split_once(",") {
    Some((first, _)) => first.to_owned()
    None => p.authors
  }
  let info = p.venue +
    " " +
    p.year.to_string() +
    "　·　" +
    p.id +
    "　·　" +
    author
  let gap = match t.design {
    Some(d) => {
      let distance = @bench.proximity(p.fs, p.bw, d.fs, d.bw)
      let sndr = p.sndr.value()
      div("design-gap", [
        plain(
          "span",
          "工况倍率 " + compact(distance.worst, digits=2) + " ×",
        ),
        if sndr.is_finite() {
          plain(
            "span",
            "设计 SNDR − 文献 HF　" +
            @format.difference(d.sndr, sndr, "sndr"),
          )
        } else {
          @r.empty()
        },
      ])
    }
    None => @r.empty()
  }
  fn value(label : String, k : Int32) -> @r.Node {
    h("td", attrs().set("data-label", label), [txt(p.display(k))])
  }
  let picked = t.choice.selected.iter().any(fn(i) { i == p.index })
  h("tr", cls(if picked { "is-picked" } else { "" }).set("key", p.index), [
    wrap("td", [title, plain("span", info), gap]),
    survey_tag(t, p),
    value("采样速度", 3),
    value("带宽", 2),
    value("SNDR HF", 5),
    value("功耗", 7),
    wrap("td", [t.choice.action(p)]),
  ])
}

///|
fn survey_pager(
  page : Int32,
  total : Int32,
  size : Int32,
  flip : (Int32) -> Unit,
) -> @r.Node {
  let max = Int32::max(1, (total + size - 1) / size)
  let start = if total == 0 { 0 } else { (page - 1) * size + 1 }
  let label = start.to_string() +
    " – " +
    Int32::min(page * size, total).to_string() +
    " / " +
    total.to_string()
  div("page-nav", [
    plain("span", label),
    wrap("span", [
      icon_button(
        "上一页",
        glyph("ChevronLeft"),
        fn() { flip(page - 1) },
        "",
        page <= 1,
      ),
      txt(page.to_string() + " / " + max.to_string()),
      icon_button(
        "下一页",
        glyph("ChevronRight"),
        fn() { flip(page + 1) },
        "",
        page >= max,
      ),
    ]),
  ])
}

///|
#export_name("surveyTable")
pub fn survey_table(t : SurveyTable) -> @r.Node {
  let rows = 10
  let n = t.list.length()
  let page = Int32::max(1, Int32::min((n + rows - 1) / rows, t.page))
  let start = (page - 1) * rows
  let count = Int32::max(0, Int32::min(n - start, rows))
  let head = [
    "文献 / 会议", "架构", "采样速度", "带宽", "SNDR HF", "功耗", "对比",
  ]
  let cols = FixedArray::makei(head.length(), fn(i) { plain("th", head[i]) })
  let body = FixedArray::makei(count, fn(i) { survey_row(t, t.list[start + i]) })
  let table = h("table", cls("survey-table"), [
    wrap("thead", [table_row(cols)]),
    wrap("tbody", body),
  ])
  let title = wrap("h3", [
    glyph("BookOpen"),
    txt(if t.nearby { "相近工况 " } else { "文献记录 " }),
    plain("span", n.to_string()),
  ])
  let order : Array[(String, String)] = []
  if t.design is Some(_) {
    order.push(("nearest", "工况从近到远"))
  }
  order.append([
    ("year", "年份从新到旧"),
    ("sndr", "SNDR 从高到低"),
    ("power", "功耗从低到高"),
    ("fs", "采样速度从高到低"),
    ("bw", "带宽从高到低"),
    ("schreier", "Schreier 从高到低"),
  ])
  let sort = selector("排序", FixedArray::from_array(order[:]), t.sort, fn(
    mode,
  ) {
    (t.order)(mode)
    (t.flip)(1)
  })
  let download = cls("plain")
    .set("disabled", n == 0)
    .set("onClick", fn() { survey_csv(t.choice, t.list) })
  let controls = div("inline-actions", [
    sort,
    h("button", download, [glyph("Download"), txt("导出 CSV")]),
  ])
  let empty = if n == 0 {
    div("no-results", [
      txt("没有匹配的文献。"),
      toolbar_action("plain", "", "清除筛选条件", t.reset),
    ])
  } else {
    @r.empty()
  }
  let list = h("section", cls("card paper-list"), [
    div("inline-actions", [title, controls]),
    div("scroll-table", [table]),
    empty,
    survey_pager(page, n, rows, t.flip),
  ])
  @r.fragment([list, survey_credit(t.choice.papers.length())])
}
