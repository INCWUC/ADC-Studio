///|
pub(all) struct WorkspacePage {
  nav : Navigation
  data : FixedArray[Recording]
  current : Recording
  records : Int32
  example : Bool
  draft : Bool
  session : Int32
  pick : (Recording) -> Unit
  stage : (FixedArray[@r.File]) -> Unit
  download : (String) -> Unit
  usage : @r.Node
  content : @r.Node
  overlays : @r.Node
}

///|
fn open_import(n : Navigation) -> Unit {
  (n.pass)(None)
  (n.show)("import")
}

///|
fn record_menu(o : WorkspacePage) -> @r.Node {
  let current = o.current
  let n = o.nav
  fn button(open : Bool) -> @r.Node {
    let title = current.note.unwrap_or(current.name)
    let p = cls("source-name")
      .set("title", if title == "" { current.name } else { title })
      .set("aria-expanded", open)
    h("button", p, [
      glyph("FileSpreadsheet"),
      plain("span", record_title(current)),
      if o.example {
        plain("em", "示例")
      } else {
        @r.empty()
      },
      glyph("ChevronDown"),
    ])
  }
  fn body(done : () -> Unit) -> @r.Node {
    let manage = h(
      "button",
      attrs().set("onClick", fn() {
        done()
        (n.show)("records")
      }),
      [
        glyph("FolderOpen"),
        txt("管理会话数据 "),
        plain(
          "span",
          o.records.to_string() + " / " + @session.RECORD_LIMIT.to_string(),
        ),
      ],
    )
    let rows = FixedArray::makei(o.data.length(), fn(i) {
      let s = o.data[i]
      let active = @r.same(s, current)
      let p = cls(if active { "active" } else { "" })
        .set("key", i)
        .set("title", s.name)
        .set("onClick", fn() {
          (o.pick)(s)
          done()
        })
      let signal = record_signal(s)
      let label = record_title(s) +
        (if signal != "" { " · " + signal } else { "" })
      h("button", p, [
        glyph("FileSpreadsheet"),
        plain("span", label),
        if active {
          glyph("Check")
        } else {
          @r.empty()
        },
      ])
    })
    let add = h(
      "button",
      attrs().set("onClick", fn() {
        open_import(n)
        done()
      }),
      [glyph("Upload"), txt("导入新数据")],
    )
    @r.fragment([manage, wrap("hr", []), @r.fragment(rows), wrap("hr", []), add])
  }
  popover(button, body, "left", "datasets")
}

///|
fn quick_exports(o : WorkspacePage) -> @r.Node {
  fn button(open : Bool) -> @r.Node {
    h("button", cls("button").set("aria-expanded", open), [
      glyph("Download"),
      txt("导出"),
      @r.component("ChevronDown", cls("down"), []),
    ])
  }
  fn body(done : () -> Unit) -> @r.Node {
    fn menu_item(kind : String, icon : String, label : String) -> @r.Node {
      let p = attrs().set("onClick", fn() {
        (o.download)(kind)
        done()
      })
      h("button", p, [glyph(icon), txt(label)])
    }
    let center = attrs().set("onClick", fn() {
      @r.navigate("export")
      done()
    })
    @r.fragment([
      if o.draft {
        plain("strong", "导出使用上次已应用的设置")
      } else {
        @r.empty()
      },
      menu_item("report", "FileChartColumn", "分析报告 · HTML"),
      menu_item("stats", "FileSpreadsheet", "性能指标 · CSV"),
      menu_item("fft", "Activity", "频谱数据 · CSV"),
      menu_item("data", "FileText", "采样数据 · CSV"),
      wrap("hr", []),
      menu_item("png", "Image", "频谱图 · PNG"),
      menu_item("paper", "FileCode", "白底矢量图 · SVG"),
      wrap("hr", []),
      h("button", center, [
        glyph("FolderOpen"),
        txt("打开导出中心"),
        glyph("ArrowRight"),
      ]),
    ])
  }
  popover(button, body, "right", "")
}

///|
fn workspace_title(o : WorkspacePage) -> @r.Node {
  let n = o.nav
  let title = div("page-name", [
    plain("h1", n.tab.name),
    o.usage,
    if n.tools {
      @r.render(record_menu, o)
    } else {
      plain("p", n.tab.sub)
    },
  ])
  let actions = if n.tools {
    div("actions", [
      if n.tab.id == "fft" {
        @r.render(quick_exports, o)
      } else {
        @r.empty()
      },
      toolbar_action("button primary", "Upload", "导入数据", fn() {
        open_import(n)
      }),
    ])
  } else {
    @r.empty()
  }
  let notice = if o.draft && @session.affected_by_draft(n.tab.id) {
    div("hint pending-tool", [
      txt("有未应用的 FFT 设置，分析和导出沿用上次结果。"),
      h("a", attrs().set("href", "#fft"), [txt("返回频谱")]),
    ])
  } else {
    @r.empty()
  }
  @r.fragment([div("title-row", [title, actions]), notice])
}

///|
#export_name("workspacePage")
pub fn workspace_page(o : WorkspacePage) -> @r.Node {
  let n = o.nav
  let style = "shell" +
    (if n.compact.value { " collapsed" } else { "" }) +
    (if n.mobile { " drawer" } else { "" }) +
    (if n.dense.value { " dense" } else { "" })
  fn drop(e : @r.Event) -> Unit {
    e.prevent_default()
    if n.dialog != "" || @r.present("dialog[open]") {
      return
    }
    let files = e.drop_list()
    if files.length() == 0 {
      return
    }
    let target = @session.drop_target(files[0].name, files.length(), n.tab.id)
    if target == "pvt" {
      (o.stage)(files)
      @r.navigate("pvt")
    } else {
      (n.pass)(Some(files[0]))
      (n.show)(target)
    }
  }
  let p = cls(style)
    .set("onDrop", drop)
    .set("onDragOver", fn(e : @r.Event) {
      if e.drag_files() {
        e.prevent_default()
      }
    })
  let page = attrs()
    .set("inert", n.mobile)
    .set("data-page", n.tab.id)
    .set("data-group", n.tab.group)
  let content = h("div", cls("content").set("key", o.session), [
    workspace_title(o),
    o.content,
  ])
  let toast = if n.toast != "" {
    h("div", cls("toast").set("role", "status"), [glyph("Check"), txt(n.toast)])
  } else {
    @r.empty()
  }
  h("div", p, [
    sidebar(n),
    h("main", page, [top_bar(n), content]),
    o.overlays,
    toast,
  ])
}
