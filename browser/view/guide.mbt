///|
pub(all) struct GuideSection {
  title : String
  paragraphs : FixedArray[String]
}

///|
fn guide_notices(version : String, licenses : String) -> @r.Node {
  let text = wrap("p", [
    txt(
      "v" +
      version +
      " · 本地单文件版。计算器、架构与误差模型用于早期估算和教学，不能替代晶体管级或流片验证。研究工具收录 B. Murmann 的 ",
    ),
    research_link(survey_archive, "ADC Performance Survey 1997–2026"),
    txt(" 公开数据。"),
    research_link(
      "https://www.analog.com/en/resources/app-notes/an-1393.html", "动态参数参考",
    ),
  ])
  let source = wrap("p", [
    txt(
      "本版本使用 MoonBit 实现分析算法和工作台交互，浏览器在本机处理数据。",
    ),
    research_link(
      "https://github.com/INCWUC/ADC-Studio", "项目源码与构建说明",
    ),
  ])
  @r.fragment([
    text,
    source,
    wrap("details", [
      plain("summary", "项目许可、第三方许可与数据来源"),
      plain("pre", licenses),
    ]),
  ])
}

///|
#export_name("helpGuide")
pub fn help_guide(
  sections : FixedArray[GuideSection],
  version : String,
  licenses : String,
) -> @r.Node {
  let (active, set) = @r.use_state(0)
  let area = @r.element_ref()
  let n = sections.length() + 1
  @r.layout_on([@r.dep(active)], fn() {
    area.current.reveal_relative("nav [aria-current]")
  })
  fn jump(i : Int32) -> Unit {
    if i < 0 || i >= n {
      return
    }
    set(i)
    area.current.jump_to(i)
  }
  fn scroll() -> Unit {
    let view = area.current.sections()
    if view.offsets.length() != n {
      return
    }
    // A short final section may share the last viewport with a section
    // selected from the contents. Do not override an explicit selection.
    let bottom = view.top + view.visible >= view.height - 2.0
    if bottom && view.offsets[active] >= view.top - 2.0 {
      return
    }
    let mut i = 0
    while i < n - 1 && view.offsets[i + 1] <= view.top + 2.0 {
      i += 1
    }
    set(if bottom { n - 1 } else { i })
  }
  fn title(i : Int32) -> String {
    if i == n - 1 {
      "版本与数据"
    } else {
      sections[i].title
    }
  }
  let items = FixedArray::makei(n, fn(i) {
    let p = attrs().set("key", i).set("onClick", fn() { jump(i) })
    if active == i {
      ignore(p.set("aria-current", "location"))
    }
    h("button", p, [txt(title(i))])
  })
  let menu = selector(
    "选择指南章节",
    FixedArray::makei(n, fn(i) { (i.to_string(), title(i)) }),
    active.to_string(),
    fn(v) { jump(numeric_value(v).to_int()) },
  )
  let body = @r.memo(sections, fn() {
    FixedArray::makei(n, fn(i) {
      let number = h("span", attrs().set("aria-hidden", "true"), [
        txt((i + 1).to_string().pad_start(2, '0')),
      ])
      let heading = wrap("h3", [number, txt(title(i))])
      let contents = if i == n - 1 {
        guide_notices(version, licenses)
      } else {
        let rows = sections[i].paragraphs
        @r.fragment(
          FixedArray::makei(rows.length(), fn(j) {
            h("p", attrs().set("key", j), [txt(rows[j])])
          }),
        )
      }
      h("section", attrs().set("key", i), [heading, contents])
    })
  })
  let region = cls("help")
    .set("ref", area)
    .set("tabIndex", 0)
    .set("aria-label", "指南正文")
    .set("onScroll", scroll)
  div("guide", [
    h("nav", attrs().set("aria-label", "指南目录"), items),
    menu,
    h("div", region, body),
  ])
}
