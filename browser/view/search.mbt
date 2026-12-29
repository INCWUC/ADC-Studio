///|
pub(all) struct Route {
  id : String
  name : String
  keywords : String
  group : String
  sub : String
  icon : @r.Opaque
}

///|
#export_name("brand")
pub fn brand(home : () -> Unit) -> @r.Node {
  let p = cls("brand")
    .set("href", "#fft")
    .set("onClick", home)
    .set("aria-label", "ADC Studio 首页")
  let logo = attrs()
    .set("width", 34)
    .set("height", 34)
    .set("src", @r.icon_url())
    .set("alt", "")
  h("a", p, [h("img", logo, []), plain("span", "ADC Studio")])
}

///|
fn route_results(routes : FixedArray[Route], query : String) -> Array[Route] {
  let key = query.to_lower().trim()
  let list : Array[Route] = []
  for t in routes {
    let terms = t.name + " " + t.keywords + " " + t.group + " " + t.sub
    if terms.to_lower().contains(key) {
      list.push(t)
    }
  }
  list
}

///|
/// Wheel and keyboard navigation share the highlighted result. Never
/// treat Enter as a command while the user is composing an IME syllable.
#export_name("toolSearch")
pub fn tool_search(
  routes : FixedArray[Route],
  go : (String) -> Unit,
) -> @r.Node {
  let (q, query) = @r.use_state("")
  let (pos, set_pos) = @r.use_state(0)
  let list = route_results(routes, q)
  let input = @r.element_ref()
  @r.active(true, fn() {
    input.current.focus()
    fn() { () }
  })
  @r.sync(pos, fn() { @r.reveal("search-" + pos.to_string()) })
  fn keydown(e : @r.Event) -> Unit {
    if e.is_composing() || !e.targets(input.current) {
      return
    }
    let count = list.length()
    match e.key() {
      "ArrowDown" | "ArrowUp" => {
        e.prevent_default()
        let step = if e.key() == "ArrowDown" { 1 } else { count - 1 }
        set_pos((pos + step) % Int32::max(1, count))
      }
      "Enter" if pos < count => {
        e.prevent_default()
        go(list[pos].id)
      }
      _ => ()
    }
  }
  let props = attrs()
    .set("ref", input)
    .set("aria-label", "输入工具名称或关键词")
    .set(
      "placeholder", "输入工具名称或关键词，如 NTF、噪声、FFT",
    )
    .set("value", q)
    .set("autoComplete", "off")
    .set("role", "combobox")
    .set("aria-autocomplete", "list")
    .set("aria-expanded", true)
    .set("aria-controls", "tool-results")
    .set("onChange", fn(e : @r.Event) {
      query(e.value())
      set_pos(0)
    })
  if pos < list.length() {
    ignore(props.set("aria-activedescendant", "search-" + pos.to_string()))
  }
  let choices = FixedArray::makei(list.length(), fn(i) {
    let t = list[i]
    let row = cls(if i == pos { "current" } else { "" })
      .set("key", t.id)
      .set("id", "search-" + i.to_string())
      .set("tabIndex", -1)
      .set("role", "option")
      .set("aria-selected", i == pos)
      .set("onMouseMove", fn() { set_pos(i) })
      .set("onClick", fn() { go(t.id) })
    h("button", row, [
      @r.glyph(t.icon),
      wrap("div", [plain("b", t.name), plain("small", t.sub)]),
      plain("span", t.group),
      glyph("ArrowRight"),
    ])
  })
  let results = cls("results")
    .set("id", "tool-results")
    .set("role", "listbox")
    .set("aria-label", "搜索结果")
  let miss = if list.is_empty() {
    plain("p", "未匹配到工具，请尝试其他关键词。")
  } else {
    @r.empty()
  }
  h("div", cls("search-dialog").set("onKeyDown", keydown), [
    h("label", cls("search-input"), [glyph("Search"), h("input", props, [])]),
    h("div", results, [@r.fragment(choices), miss]),
    h("footer", cls("search-keys"), [
      plain("span", list.length().to_string() + " 个工具"),
      plain("kbd", "↑"),
      plain("kbd", "↓"),
      txt(" 选择 "),
      plain("kbd", "Enter"),
      txt(" 打开 "),
      plain("kbd", "Esc"),
      txt(" 关闭"),
    ]),
  ])
}
