///|
pub(all) struct Navigation {
  version : String
  routes : FixedArray[Route]
  tab : Route
  tools : Bool
  appearance : Appearance
  compact : Preference
  dense : Preference
  mobile : Bool
  drawer : (Bool) -> Unit
  folded : FixedArray[String]
  fold : (FixedArray[String]) -> Unit
  dialog : String
  show : (String) -> Unit
  file : @r.File?
  pass : (@r.File?) -> Unit
  toast : String
  notify : (String) -> Unit
}

///|
fn find_page(routes : FixedArray[Route], id : String) -> Route {
  for page in routes {
    if page.id == id {
      return page
    }
  }
  routes[0]
}

///|
#export_name("useNavigation")
pub fn use_navigation(
  routes : FixedArray[Route],
  version : String,
  leave : (String) -> Unit,
) -> Navigation {
  let appearance = use_appearance()
  let compact = use_preference("compact", false)
  let dense = use_preference("dense", false)
  let (tab, go) = @r.use_initial(fn() { find_page(routes, @r.hash_route()) })
  let (mobile, drawer) = @r.use_state(false)
  let empty : FixedArray[String] = []
  let (folded, fold) = @r.use_state(empty)
  let (dialog, show) = @r.use_state("")
  let nothing : @r.File? = None
  let (file, pass) = @r.use_state(nothing)
  let (toast, tell) = @r.use_state("")
  let timer = @r.use_ref(fn() { () })
  let notify = @r.memo(true, fn() {
    fn(text : String) {
      tell(text)
      (timer.current)()
      timer.current = @r.after(3200, fn() { tell("") })
    }
  })
  @r.mount(fn() {
    let resize = @r.watch_media("(min-width:901px)", fn(wide) {
      if wide {
        drawer(false)
      }
    })
    let change = @r.listen(
      false,
      "hashchange",
      fn(_) {
        let next = find_page(routes, @r.hash_route())
        go(next)
        leave(next.id)
        drawer(false)
        show("")
        pass(None)
        @r.top()
      },
      false,
    )
    fn() {
      resize()
      change()
      (timer.current)()
    }
  })
  @r.active(mobile, fn() {
    @r.temporary_focus(".brand-wrap .hide-desktop", ".top .hide-desktop")
  })
  @r.effect_on([@r.dep(dialog)], fn() {
    @r.listen(
      false,
      "keydown",
      fn(e) {
        if e.is_composing() {
          return
        }
        if e.key() == "Escape" && dialog == "" {
          drawer(false)
        }
        if dialog != "" || @r.present(".fullscreen, dialog[open]") {
          return
        }
        let command = @session.shortcut(e.key(), e.modified(), e.target_tag())
        if command == "" {
          return
        }
        if command != "help" {
          e.prevent_default()
        }
        if command == "import" {
          pass(None)
        }
        show(command)
      },
      false,
    )
  })
  @r.effect_on([@r.dep(tab)], fn() {
    @r.document_title(tab.name + " · ADC Studio")
    fold(@session.fold_group(folded, tab.group, true))
    fn() { () }
  })
  @r.effect_on(
    [@r.dep(tab), @r.dep(compact.value), @r.dep(mobile), @r.dep(folded)],
    fn() {
      @r.reveal_current(".side-nav .current")
      fn() { () }
    },
  )
  {
    routes,
    version,
    tab,
    tools: @session.data_tool(tab.id),
    appearance,
    compact,
    dense,
    mobile,
    drawer,
    folded,
    fold,
    dialog,
    show,
    file,
    pass,
    toast,
    notify,
  }
}

///|
fn nav_item(n : Navigation, page : Route) -> @r.Node {
  let current = n.tab.id == page.id
  let p = cls(if current { "current" } else { "" })
    .set("key", page.id)
    .set("href", "#" + page.id)
    .set("aria-label", page.name)
    .set("onClick", fn() { (n.drawer)(false) })
  if current {
    ignore(p.set("aria-current", "page"))
  }
  if !n.compact.value {
    ignore(p.set("title", page.name))
  }
  h("a", p, [@r.glyph(page.icon), plain("span", page.name)])
}

///|
fn nav_group(n : Navigation, name : String) -> @r.Node {
  let folded = n.folded.iter().any(fn(s) { s == name })
  let button = cls("nav-title")
    .set("aria-expanded", !folded)
    .set("onClick", fn() {
      (n.fold)(@session.fold_group(n.folded, name, false))
    })
  let children = [h("button", button, [txt(name), glyph("ChevronDown")])]
  for page in n.routes {
    if page.group == name {
      children.push(nav_item(n, page))
    }
  }
  h(
    "div",
    cls(if folded { "nav-group folded" } else { "nav-group" }).set("key", name),
    FixedArray::from_array(children[:]),
  )
}

///|
fn sidebar(n : Navigation) -> @r.Node {
  let dismiss = fn() { (n.drawer)(false) }
  let background = if n.mobile {
    h(
      "button",
      cls("backdrop")
      .set("tabIndex", -1)
      .set("aria-label", "关闭导航")
      .set("onClick", dismiss),
      [],
    )
  } else {
    @r.empty()
  }
  let header = div("brand-wrap", [
    brand(dismiss),
    icon_button("关闭菜单", glyph("X"), dismiss, "hide-desktop", false),
  ])
  let names : Array[String] = []
  for route in n.routes {
    if !names.contains(route.group) {
      names.push(route.group)
    }
  }
  let list = cls("side-nav")
    .set("aria-label", "工具导航")
    .set("onScroll", fn(e : @r.Event) { e.scroll_offset("--nav-shift") })
  let nav = h(
    "nav",
    list,
    FixedArray::makei(names.length(), fn(i) { nav_group(n, names[i]) }),
  )
  let action = attrs()
    .set("aria-label", "工作台设置")
    .set("title", "工作台设置")
    .set("onClick", fn() { (n.show)("settings") })
  let footer = div("side-bottom", [
    h("button", action, [
      glyph("Settings"),
      plain("span", "工作台设置"),
      plain("small", "v" + n.version),
    ]),
  ])
  let aside = attrs()
    .set("aria-label", "ADC Studio 导航")
    .set("inert", n.mobile && n.dialog != "")
  @r.fragment([background, h("aside", aside, [header, nav, footer])])
}

///|
fn top_bar(n : Navigation) -> @r.Node {
  let collapse = fn() { (n.compact.set)(!n.compact.value) }
  let search = cls("global-search")
    .set("aria-label", "搜索工具")
    .set("onClick", fn() { (n.show)("search") })
  let project = cls("project-button")
    .set("aria-label", "工程与模板")
    .set("title", "工程与模板")
    .set("onClick", fn() { (n.show)("project") })
  h("header", cls("top"), [
    icon_button(
      "切换侧栏",
      glyph("PanelLeft"),
      collapse,
      "hide-phone",
      false,
    ),
    icon_button(
      "打开导航",
      glyph("Menu"),
      fn() { (n.drawer)(true) },
      "hide-desktop",
      false,
    ),
    h("i", cls("separator"), []),
    div("mobile-brand", [brand(fn() { () })]),
    div("crumb", [
      txt(n.tab.group),
      glyph("ChevronRight"),
      plain("b", n.tab.name),
    ]),
    div("space", []),
    h("button", search, [
      glyph("Search"),
      plain("span", "搜索工具"),
      plain("kbd", "Ctrl K"),
    ]),
    h("button", project, [glyph("FolderOpen"), plain("span", "工程")]),
    h("span", cls("local").set("title", "数据仅在当前浏览器处理"), [
      wrap("i", []),
      txt("本地运行"),
    ]),
    h("i", cls("separator"), []),
    appearance_button(n.appearance),
    icon_button(
      "使用指南",
      glyph("CircleHelp"),
      fn() { (n.show)("help") },
      "",
      false,
    ),
  ])
}

///|
#export_name("settingsBody")
pub fn settings_body(n : Navigation) -> @r.Node {
  let keys = [
    ("搜索工具", "Ctrl K"),
    ("导入数据", "Ctrl O"),
    ("工程与模板", "Ctrl S"),
    ("使用指南", "?"),
    ("关闭弹窗或全屏", "Esc"),
  ]
  let shortcuts = FixedArray::makei(keys.length(), fn(i) {
    let (name, key) = keys[i]
    h("div", cls("shortcut").set("key", key), [txt(name), plain("kbd", key)])
  })
  div("settings", [
    plain("h4", "工作台外观"),
    appearance_picker(n.appearance),
    plain("h4", "布局"),
    toggle("收起桌面侧栏", n.compact.value, n.compact.set),
    toggle("紧凑布局", n.dense.value, n.dense.set),
    div("hint", [
      glyph("ShieldCheck"),
      txt(
        "计算在本地完成。仅保存外观和布局偏好，刷新前请通过「工程」保存本次数据和分析设置。",
      ),
    ]),
    plain("h4", "键盘快捷键"),
    @r.fragment(shortcuts),
    toolbar_action("button", "CircleHelp", "使用指南与版本信息", fn() {
      (n.show)("help")
    }),
  ])
}
