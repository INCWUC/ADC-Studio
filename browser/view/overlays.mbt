///|
priv struct TipPosition {
  left : Double
  top : Double
}

///|
#export_name("tip")
pub fn tip(text : String, help : Bool) -> @r.Node {
  let initial : TipPosition? = None
  let (position, show) = @r.use_state(initial)
  fn dismiss() -> Unit {
    show(None)
  }
  @r.active(position is Some(_), fn() {
    let scroll = @r.listen(false, "scroll", fn(_) { dismiss() }, true)
    let resize = @r.listen(false, "resize", fn(_) { dismiss() }, false)
    let key = @r.listen(
      false,
      "keydown",
      fn(e) { if e.key() == "Escape" { dismiss() } },
      false,
    )
    fn() {
      scroll()
      resize()
      key()
    }
  })
  fn open(e : @r.Event) -> Unit {
    let box = e.box()
    let left = Double::min(
      @r.width() - 248.0,
      Double::max(8.0, box.left - 112.0),
    )
    let top = box.top +
      (if box.top > @r.height() - 150.0 { -112.0 } else { 25.0 })
    show(Some({ left, top, }))
  }
  let p = cls("tip")
    .set("tabIndex", 0)
    .set("role", "note")
    .set("aria-label", text)
    .set("onMouseEnter", open)
    .set("onMouseLeave", dismiss)
    .set("onFocus", open)
    .set("onClick", open)
    .set("onBlur", dismiss)
  let content = match position {
    Some(point) =>
      h(
        "span",
        cls("tip-pop").set(
          "style",
          attrs().set("left", point.left).set("top", point.top),
        ),
        [txt(text)],
      )
    None => @r.empty()
  }
  h("span", p, [glyph(if help { "CircleHelp" } else { "Info" }), content])
}

///|
/// Take a snapshot of the current subview when the help button is clicked.
/// The manual may open on top of an existing native dialog.
#export_name("usage")
pub fn usage(
  topic : String,
  title : String,
  body : (String, String, () -> Unit) -> @r.Node,
) -> @r.Node {
  let initial : String? = None
  let (view, select) = @r.use_state(initial)
  let name = match topic {
    "citation" => "专题文献"
    "measurement" => "性能记录"
    _ => title
  }
  let label = name + " · 使用说明"
  let p = cls("usage-button")
    .set("type", "button")
    .set("aria-haspopup", "dialog")
    .set("title", label)
    .set("onClick", fn(e : @r.Event) {
      let key = e.element().closest_attr("dialog, .content", "data-manual-view")
      select(Some(key))
    })
  let overlay = match view {
    None => @r.empty()
    Some(tab) => @r.portal(body(label, tab, fn() { select(None) }))
  }
  @r.fragment([h("button", p, [icon("BookOpen"), txt("使用说明")]), overlay])
}

///|
/// Close while the native dialog is mounted so focus is returned to the
/// opener. Cancelling an inner dialog must not close the outer dialog.
#export_name("dialog")
pub fn dialog(
  title : String,
  mark : @r.Node,
  manual_btn : @r.Node,
  close : () -> Unit,
  children : @r.Node,
  wide : Bool,
) -> @r.Node {
  let node = @r.element_ref()
  @r.mount(fn() {
    let box = node.current
    box.show_modal()
    fn() { box.close() }
  })
  let p = cls(if wide { "wide" } else { "" })
    .set("aria-label", title)
    .set("ref", node)
    .set("onClick", fn(e : @r.Event) { if e.surface() { close() } })
    .set("onCancel", fn(e : @r.Event) {
      e.prevent_default()
      e.stop()
      close()
    })
  let header = h("div", cls("dialog-title"), [
    h("h2", attrs(), [mark, txt(title)]),
    manual_btn,
    icon_button("关闭", glyph("X"), close, "", false),
  ])
  h("dialog", p, [h("div", cls("dialog-inside"), [header, children])])
}

///|
#export_name("popover")
pub fn popover(
  button : (Bool) -> @r.Node,
  body : (() -> Unit) -> @r.Node,
  align : String,
  id : String,
) -> @r.Node {
  let (open, show) = @r.use_state(false)
  let node = @r.element_ref()
  @r.active(open, fn() {
    let tap = @r.listen(
      true,
      "pointerdown",
      fn(e) { if !node.current.contains(e) { show(false) } },
      false,
    )
    let key = @r.listen(
      true,
      "keydown",
      fn(e) { if e.key() == "Escape" { show(false) } },
      false,
    )
    fn() {
      tap()
      key()
    }
  })
  let trigger = cls("pop-trigger").set("onClick", fn() { show(!open) })
  let menu = if open {
    h("div", cls("pop-menu " + align), [body(fn() { show(false) })])
  } else {
    @r.empty()
  }
  h("div", cls("pop " + id).set("ref", node), [
    h("div", trigger, [button(open)]),
    menu,
  ])
}
