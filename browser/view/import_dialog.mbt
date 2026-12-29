///|
pub(all) struct OpenFile {
  file : @r.File
  fmt : String
  example : Bool
  settings : ImportSettings?
}

///|
pub(all) struct ImportInfo {
  name : String
  format : String
  rows : Int32
  channels : FixedArray[ImportColumn]
  initial : ImportSettings
}

///|
pub(all) struct Tutorial {
  name : String
  label : String
  sub : String
  fmt : String
}

///|
pub(all) struct ReaderEvents {
  progress : (Double) -> Unit
  ready : (ImportInfo) -> Unit
  preview : (Int32, PreviewData) -> Unit
  fail : (Int32, String) -> Unit
  result : (Int32, Recording) -> Unit
}

///|
pub(all) struct LocalReader {
  close : () -> Unit
  preview : (Int32, ImportSettings, Int32) -> Unit
  seek : (Int32, Int32) -> Unit
  accept : (Int32) -> Unit
}

///|
pub(all) struct ImportDialog {
  initial : OpenFile?
  format : String
  formats : FixedArray[OptionItem]
  examples : FixedArray[Tutorial]
  sample : (String) -> String
  folder : @r.Node
  title : (String) -> String
  close : () -> Unit
  start : (OpenFile, ReaderEvents) -> LocalReader
  add : (Recording, OpenFile) -> Unit
  fields : (ImportInfo, ImportSettings, (@r.Props) -> Unit, () -> Unit) -> @r.Node
  preview : (PreviewData, (Int32) -> Unit, Bool) -> @r.Node
}

///|
extern "js" fn update_settings(
  s : ImportSettings,
  patch : @r.Props,
) -> ImportSettings =
  #| (s,patch)=>Object.keys(patch).every(k=>s[k]===patch[k]) ? s : {...s,...patch}

///|
fn tutorials(io : ImportDialog, open : (OpenFile?) -> Unit) -> @r.Node {
  let icons = ["Cpu", "ArrowLeftRight", "Binary"]
  let items = FixedArray::makei(io.examples.length(), fn(i) {
    let example = io.examples[i]
    fn load() -> Unit {
      let file = @r.make_file(
        example.name,
        (io.sample)(example.fmt),
        "text/csv",
      )
      open(Some({ file, fmt: example.fmt, example: true, settings: None, }))
    }
    fn download() -> Unit {
      @r.save_text(
        example.name,
        (io.sample)(example.fmt),
        "text/csv;charset=utf-8",
      )
    }
    h(
      "div",
      cls("format-example example-" + i.to_string()).set("key", example.fmt),
      [
        h("button", attrs().set("onClick", load), [
          glyph(icons[i]),
          plain("strong", example.label),
          plain("span", example.sub),
          glyph("ChevronRight"),
        ]),
        icon_button(
          "下载 " + example.label + " 示例",
          glyph("Download"),
          download,
          "",
          false,
        ),
      ],
    )
  })
  div("capture-intro", [
    plain("h3", "用示例试一次"),
    div("capture-examples", items),
    wrap("details", [
      wrap("summary", [txt("怎样从 Cadence 导出 "), glyph("ChevronDown")]),
      plain(
        "p", "在 ViVA 波形窗口选中需要的输出和转换时钟，用 Trace → Export 导出 CSV 或 VCSV。部分版本使用 Trace → Save。请保留信号名和时间，选择足够的小数位。",
      ),
      plain(
        "p", "同一列时间对应多个信号，选择 Spectre CSV。有 X/Y 列对或一个 X 对多个 Y 时，选择 ViVA CSV。若文件包含以分号开头的 Version、X/Y 和类型说明，选择 ViVA VCSV。",
      ),
      plain(
        "p", "已有稳定输出码可逐行导入。变步长瞬态可设置 ADC 采样率，或用 CLK / EOC 触发并调整延时。高精度 FFT 建议仿真时设置 strobeperiod，使保存点与采样时刻一致。",
      ),
      plain(
        "p", "仅导入时间域实数或数字波形。原始 PSF、PSFXL 数据库和 ViVA 会话文件请先导出为 CSV / VCSV。",
      ),
    ]),
  ])
}

///|
fn import_error(
  s : ImportSettings,
  msg : String,
  change : (@r.Props) -> Unit,
) -> @r.Node {
  fn sample(mode : String) -> Unit {
    change(attrs().set("sampling", mode).set("phaseSec", 0))
  }
  let shortcuts = if s.sampling == "rows" && s.time != -1 {
    let edge = if s.clock >= 0 {
      toolbar_action("button sm", "", "设置时钟边沿", fn() {
        sample("edge")
      })
    } else {
      @r.empty()
    }
    @r.fragment([
      toolbar_action("button sm", "", "设置固定采样率", fn() {
        sample("grid")
      }),
      edge,
    ])
  } else {
    @r.empty()
  }
  div("capture-error", [
    glyph("AlertTriangle"),
    plain("h3", "请调整导入设置"),
    h("div", attrs().set("role", "alert"), [txt(msg)]),
    shortcuts,
  ])
}

///|
fn file_target(
  name : String,
  progress : Double,
  busy : Bool,
  style : String,
  choose : () -> Unit,
  folder : @r.Node,
) -> @r.Node {
  let state = if busy {
    h("progress", attrs().set("max", 100).set("value", progress), [])
  } else {
    wrap("span", [
      txt("Spectre CSV、ViVA CSV / VCSV、TXT、TSV、DAT、MAT"),
      wrap("br", []),
      txt("文本最大 256 MiB · 支持差分电压、码字与多位总线"),
    ])
  }
  h("button", cls("filedrop" + style).set("onClick", choose), [
    if busy {
      glyph("Activity")
    } else {
      folder
    },
    plain(
      "strong",
      if busy {
        "正在解析 " + name
      } else {
        "点击选择或拖入仿真数据"
      },
    ),
    state,
  ])
}

///|
fn settings_patch(s : ImportSettings) -> @r.Props = "%identity"

///|
/// Invalidate the previous preview immediately on edits, before the next
/// debounced request is sent. The worker is owned by one file selection.
#export_name("importDialog")
pub fn import_dialog(io : ImportDialog) -> @r.Node {
  let (fmt, set_format) = @r.use_state(io.format)
  let (selection, open) = @r.use_state(io.initial)
  let empty_info : ImportInfo? = None
  let empty_options : ImportSettings? = None
  let empty_preview : PreviewData? = None
  let (info, describe) = @r.use_state(empty_info)
  let (settings, update) = @r.use_state(empty_options)
  let (view, preview) = @r.use_state(empty_preview)
  let (error, report) = @r.use_state("")
  let (progress, advance) = @r.use_state(0.0)
  let (drag, over) = @r.use_state(false)
  let (pending, wait_for) = @r.use_state(false)
  let (saving, save_now) = @r.use_state(false)
  let input = @r.element_ref()
  let body = @r.element_ref()
  let empty_worker : LocalReader? = None
  let worker = @r.use_ref(empty_worker)
  let revision = @r.use_ref(0)
  let position = @r.use_ref(0)
  let draft = @r.use_ref(empty_options)
  fn replace(next : OpenFile?) -> Unit {
    revision.current += 1
    open(next)
  }
  fn change(patch : @r.Props) -> Unit {
    guard draft.current is Some(old) else { return }
    let next = update_settings(old, patch)
    if @r.same(old, next) {
      return
    }
    revision.current += 1
    draft.current = Some(next)
    update(Some(next))
    wait_for(true)
    report("")
  }
  @r.effect_on([@r.dep(selection)], fn() {
    revision.current += 1
    position.current = 0
    draft.current = None
    describe(None)
    update(None)
    preview(None)
    report("")
    advance(0.0)
    wait_for(false)
    save_now(false)
    body.current.scroll_parent("dialog")
    guard selection is Some(source) else { return fn() { () } }
    set_format(source.fmt)
    let mut live = true
    let events : ReaderEvents = {
      ready: fn(details) {
        if !live {
          return
        }
        let form = source.settings.unwrap_or(details.initial)
        describe(Some(details))
        draft.current = Some(form)
        update(Some(form))
        wait_for(true)
        advance(100.0)
      },
      progress: fn(pct) { if live { advance(pct) } },
      preview: fn(id, data) {
        if !live || id != revision.current {
          return
        }
        position.current = data.start
        preview(Some(data))
        report("")
        wait_for(false)
      },
      fail: fn(id, message) {
        if !live || (id >= 0 && id != revision.current) {
          return
        }
        report(message)
        preview(None)
        wait_for(false)
        save_now(false)
      },
      result: fn(id, data) {
        if live && id == revision.current {
          (io.add)(data, source)
        }
      },
    }
    let handle = (io.start)(source, events)
    worker.current = Some(handle)
    fn() {
      live = false
      worker.current = None
      (handle.close)()
    }
  })
  @r.effect_on([@r.dep(info), @r.dep(settings)], fn() {
    guard info is Some(_) && settings is Some(s) else { return fn() { () } }
    revision.current += 1
    let id = revision.current
    @r.after(45, fn() {
      if worker.current is Some(w) && id == revision.current {
        (w.preview)(id, s, position.current)
      }
    })
  })
  fn read(file : @r.File) -> Unit {
    replace(Some({ file, fmt, example: false, settings: None, }))
  }
  fn select_format(next : String) -> Unit {
    set_format(next)
    if selection is Some(current) {
      replace(Some({ ..current, fmt: next, settings: None, }))
    }
  }
  fn choose() -> Unit {
    input.current.click()
  }
  fn seek(i : Int32) -> Unit {
    if worker.current is Some(w) {
      (w.seek)(revision.current, i)
    }
  }
  let loaded = info is Some(_) && settings is Some(_)
  let busy = selection is Some(_) && !loaded && error == ""
  let blocked = saving || pending || !loaded || view is None || error != ""
  fn accept() -> Unit {
    if !blocked && worker.current is Some(w) {
      save_now(true)
      (w.accept)(revision.current)
    }
  }
  let root = cls(if loaded { "capture has-data" } else { "capture " })
    .set("ref", body)
    .set("onDragOver", fn(e : @r.Event) {
      e.prevent_default()
      e.stop()
      over(true)
    })
    .set("onDragLeave", fn(e : @r.Event) {
      if e.left_container() {
        over(false)
      }
    })
    .set("onDrop", fn(e : @r.Event) {
      e.prevent_default()
      e.stop()
      over(false)
      if e.dropped() is Some(file) {
        read(file)
      }
    })
  let chooser = attrs()
    .set("type", "file")
    .set("ref", input)
    .set("hidden", true)
    .set("accept", ".csv,.vcsv,.txt,.tsv,.dat,.mat,.prn,.out")
    .set("onChange", fn(e : @r.Event) {
      if e.file() is Some(file) {
        read(file)
      }
    })
  let format = div("capture-format", [
    plain("span", "文件格式"),
    choice(io.formats, fmt, "文件格式", select_format, false),
  ])
  let style = if drag { " over" } else { "" }
  let file_name = match selection {
    Some(item) => item.file.name
    None => ""
  }
  let (top, content) = match (info, settings) {
    (Some(details), Some(s)) => {
      let example = if selection is Some(item) && item.example {
        "示例 · "
      } else {
        ""
      }
      let count = details.channels
        .iter()
        .filter(fn(c) { c.kind != "time" })
        .count()
      let title = (io.title)(details.format) +
        " · " +
        count.to_string() +
        " 路信号 · " +
        ticks_text(details.rows) +
        " 行"
      let file = h(
        "button",
        cls("filedrop loaded" + style).set("onClick", choose),
        [
          glyph("FileSpreadsheet"),
          wrap("span", [
            plain("strong", example + details.name),
            plain("small", title),
          ]),
          plain("span", "更换"),
        ],
      )
      let back = icon_button(
        "返回文件选择",
        glyph("X"),
        fn() {
          replace(None)
          set_format("auto")
        },
        "",
        false,
      )
      let settings = (io.fields)(details, s, change, fn() {
        change(settings_patch(details.initial))
      })
      let result = if error != "" {
        import_error(s, error, change)
      } else if view is Some(snapshot) {
        (io.preview)(snapshot, seek, saving || pending)
      } else {
        div("capture-error", [
          glyph("Activity"),
          txt("正在计算取样位置…"),
        ])
      }
      let preview_panel = cls(
        if pending {
          "capture-inspect updating"
        } else {
          "capture-inspect"
        },
      ).set("aria-live", "polite")
      (
        div("capture-top", [format, file, back]),
        div("capture-panes", [settings, h("section", preview_panel, [result])]),
      )
    }
    _ => {
      let message = if error != "" {
        h("div", cls("hint warning").set("role", "alert"), [
          glyph("AlertTriangle"),
          txt(error),
        ])
      } else if !busy {
        tutorials(io, replace)
      } else {
        @r.empty()
      }
      (
        div("capture-top", [format]),
        @r.fragment([
          file_target(file_name, progress, busy, style, choose, io.folder),
          message,
        ]),
      )
    }
  }
  let jump = if loaded {
    toolbar_action(
      "plain jump-preview",
      "",
      if error != "" {
        "查看问题"
      } else {
        "查看预览"
      },
      fn() { body.current.scroll_to(".capture-inspect") },
    )
  } else {
    @r.empty()
  }
  let status = if !loaded {
    "文件仅在本机处理"
  } else if pending {
    "更新预览中…"
  } else if view is Some(data) && settings is Some(s) {
    "分析前 " + ticks_text(data.n) + " 点 · OSR " + decimal(s.osr)
  } else {
    "请核对参数"
  }
  let submit = if loaded {
    let p = cls("button primary")
      .set("aria-disabled", blocked)
      .set("disabled", blocked)
      .set("onClick", accept)
    h("button", p, [txt("导入并分析"), glyph("ArrowRight")])
  } else {
    toolbar_action("button primary", "FolderOpen", "选择文件", choose)
  }
  let foot = div("dialog-foot", [
    jump,
    div("privacy-note", [glyph("ShieldCheck"), txt(status)]),
    toolbar_action("button", "", "取消", io.close),
    submit,
  ])
  h("div", root, [h("input", chooser, []), top, content, foot])
}
