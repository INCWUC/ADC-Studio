///|
pub(all) struct Comparison {
  points : FixedArray[@bench.DesignPoint]
  reference : Int32
  colors : FixedArray[String]
  select : (Int32) -> Unit
}

///|
fn comparison_style(c : Comparison, i : Int32) -> @r.Props {
  attrs().set("--point-ink", c.colors[i])
}

///|
#export_name("pointStrip")
pub fn point_strip(
  c : Comparison,
  axis : String,
  status : FixedArray[String],
) -> @r.Node {
  let buttons = FixedArray::makei(c.points.length(), fn(i) {
    let d = c.points[i]
    let mark = @bench.design_letter(i)
    let value = @format.reading(d.reading(axis), axis)
    let title = mark +
      " · " +
      d.name +
      " · " +
      value +
      (if status[i] != "" { " · " + status[i] } else { "" })
    let line = (if status[i] != "" { status[i] } else { value }) +
      review_suffix(d)
    let props = cls("point-chip")
      .set("key", i)
      .set("aria-label", "以 " + mark + " " + d.name + " 为基准")
      .set("aria-pressed", c.reference == i)
      .set("style", comparison_style(c, i))
      .set("title", title)
      .set("onClick", fn() { (c.select)(i) })
    h("button", props, [
      plain("i", mark),
      wrap("span", [plain("strong", d.name), plain("small", line)]),
    ])
  })
  let p = cls("point-strip")
    .set("role", "group")
    .set("aria-label", "选择基准设计")
    .set("style", attrs().set("--point-count", c.points.length()))
  h("div", p, buttons)
}

///|
#export_name("designCompare")
pub fn design_compare(
  c : Comparison,
  edit : (Int32) -> Unit,
  download : () -> Unit,
) -> @r.Node {
  let points = c.points
  let baseline = points[c.reference]
  let columns = [
    "设计点", "采样率 / 带宽", "SNDR", "功耗", "Walden", "Schreier", "编辑",
  ]
  let axes = ["sndr", "power", "walden", "schreier"]
  let head = wrap("header", [
    wrap("h3", [
      glyph("GitCompareArrows"),
      txt("设计对比 "),
      plain("span", points.length().to_string() + " / 6"),
    ]),
    toolbar_action("plain", "Download", "导出设计 CSV", download),
  ])
  let labels = FixedArray::makei(columns.length(), fn(i) {
    h("span", attrs().set("role", "columnheader").set("key", i), [
      txt(columns[i]),
    ])
  })
  let title = h("div", cls("point-head").set("role", "row"), labels)
  let entries = FixedArray::makei(points.length(), fn(i) {
    let d = points[i]
    let mark = @bench.design_letter(i)
    let base = i == c.reference
    let select = attrs()
      .set("aria-label", "设为基准 " + mark)
      .set("aria-pressed", base)
      .set("onClick", fn() { (c.select)(i) })
    let style = cls(if base { "point-row ref" } else { "point-row" })
      .set("key", i)
      .set("role", "row")
      .set("style", comparison_style(c, i))
    let name = (if base { "基准 · " } else { "" }) +
      @bench.design_name(d.source) +
      review_suffix(d)
    let rowhead = h("button", select, [
      plain("i", mark),
      wrap("span", [plain("b", d.name), plain("small", name)]),
    ])
    let values = FixedArray::makei(axes.length(), fn(j) {
      let key = axes[j]
      let mine = d.reading(key)
      let delta = if base {
        "基准"
      } else {
        @format.difference(mine, baseline.reading(key), key)
      }
      let p = cls("point-number")
        .set("key", key)
        .set("role", "cell")
        .set("data-label", columns[j + 2])
      h("div", p, [
        plain("b", @format.reading(mine, key)),
        plain("small", delta),
      ])
    })
    let button = icon_button(
      "编辑设计 " + mark,
      glyph("PenLine"),
      fn() { edit(i) },
      "",
      false,
    )
    h("div", style, [
      h("div", attrs().set("role", "rowheader"), [rowhead]),
      h("div", cls("point-frequency").set("role", "cell"), [
        plain("span", @format.rate(d.fs)),
        plain("small", frequency(d.bw)),
      ]),
      @r.fragment(values),
      h("div", attrs().set("role", "cell"), [button]),
    ])
  })
  let table = h(
    "div",
    cls("point-table")
    .set("role", "table")
    .set("aria-label", "设计指标对比"),
    [title, @r.fragment(entries)],
  )
  let help = "点名称切换基准。下排读数相对 " +
    @bench.design_letter(c.reference) +
    "，SNDR 与 Schreier 为差值，功耗与 Walden 为倍率。横线表示缺少数据。"
  h("section", cls("card design-compare"), [head, table, plain("p", help)])
}
