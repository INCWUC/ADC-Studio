///|
pub(all) struct Instruction {
  action : String
  detail : String
}

///|
pub(all) struct Guide {
  intro : String
  steps : FixedArray[Instruction]
  example : String
  tip : String
}

///|
pub(all) struct Chapter {
  id : String
  label : String
  guide : Guide
}

///|
/// Highlight names of controls in the prose without treating imported
/// content as markup. Unmatched brackets are rendered as ordinary text.
fn instructions(value : String) -> @r.Node {
  let nodes : Array[@r.Node] = []
  let mut rest = value[:]
  while rest.find("「") is Some(i) {
    let tail = rest[i + 1:]
    guard tail.find("」") is Some(j) else { break }
    if j == 0 {
      break
    }
    if i > 0 {
      nodes.push(txt(rest[:i].to_owned()))
    }
    let key = nodes.length()
    nodes.push(
      h("strong", attrs().set("key", key), [txt(rest[i:i + j + 2].to_owned())]),
    )
    rest = tail[j + 1:]
  }
  if rest.length() > 0 {
    nodes.push(txt(rest.to_owned()))
  }
  h("p", attrs(), FixedArray::from_array(nodes[:]))
}

///|
fn manual_note(glyph : String, title : String, detail : String) -> @r.Node {
  h("section", attrs(), [
    h("h3", attrs(), [icon(glyph), txt(title)]),
    instructions(detail),
  ])
}

///|
/// The guide owns its subview. Switching to another chapter must not
/// change the user's active measurement, settings or selected instrument.
#export_name("manualBody")
pub fn manual(
  guide : Guide,
  chapters : FixedArray[Chapter],
  view : String,
) -> @r.Node {
  let mut initial = 0
  for i in 0..<chapters.length() {
    if chapters[i].id == view {
      initial = i + 1
      break
    }
  }
  let (index, select) = @r.use_state(initial)
  let current = if index == 0 { guide } else { chapters[index - 1].guide }
  let tabs = if chapters.length() == 0 {
    @r.empty()
  } else {
    let buttons = FixedArray::makei(chapters.length() + 1, fn(i) {
      let title = if i == 0 { "基本操作" } else { chapters[i - 1].label }
      let p = cls(if i == index { "selected" } else { "" })
        .set("type", "button")
        .set("key", i)
        .set("aria-pressed", i == index)
        .set("onClick", fn() { select(i) })
      h("button", p, [txt(title)])
    })
    h(
      "div",
      cls("seg manual-tabs")
      .set("role", "group")
      .set("aria-label", "使用说明主题"),
      buttons,
    )
  }
  let steps = FixedArray::makei(current.steps.length(), fn(i) {
    let { action, detail, } = current.steps[i]
    h("li", attrs().set("key", action), [
      h("span", attrs().set("aria-hidden", "true"), [txt((i + 1).to_string())]),
      h("div", attrs(), [h("h3", attrs(), [txt(action)]), instructions(detail)]),
    ])
  })
  let body = cls("manual")
    .set("key", index)
    .set("tabIndex", 0)
    .set("aria-label", "使用说明正文")
  @r.fragment([
    tabs,
    h("article", body, [
      h("p", cls("manual-intro"), [txt(current.intro)]),
      h("ol", attrs().set("aria-label", "操作步骤"), steps),
      manual_note("FlaskConical", "操作示例", current.example),
      manual_note("Lightbulb", "注意事项", current.tip),
    ]),
  ])
}
