///|
pub(all) struct ProjectPlan {
  size : Double
  sources : Int32
  raw : Bool
  benchmark : Bool
  batch : Bool
  laboratory : Bool
  issue : String
  save : (Bool, String) -> ProjectSaved
}

///|
pub(all) struct ProjectSaved {
  size : Double
  issue : String
}

///|
pub(all) struct LoadPreview {
  snapshot : @r.Opaque
  template : Bool
  compact : Bool
  label : String
}

///|
pub(all) struct ProjectDialog {
  origin : @r.Opaque
  source : Recording
  base : String
  fs : Double
  n : Int32
  dirty : Int32
  captured : Bool
  file : @r.File?
  manage : () -> Unit
  notify : (String) -> Unit
  prepare : (Bool) -> ProjectPlan
  open : (@r.File, (LoadPreview) -> Unit, (String) -> Unit) -> Unit
  replace : (@r.File, LoadPreview?, (String) -> Unit) -> () -> Unit
  restore : (@r.Opaque) -> Unit
}

///|
fn project_error(problem : String) -> @r.Node {
  if problem == "" {
    @r.empty()
  } else {
    h("div", cls("error-text").set("role", "alert"), [txt(problem)])
  }
}

///|
fn project_plan(
  io : ProjectDialog,
  plan : ProjectPlan,
  compact : Bool,
  slim : (Bool) -> Unit,
  warn : (String) -> Unit,
) -> @r.Node {
  let label = if compact { "精简工程" } else { "完整工程" }
  let slim_possible = compact ||
    plan.sources > 1 ||
    plan.raw ||
    plan.benchmark ||
    plan.batch ||
    plan.laboratory ||
    plan.issue != ""
  let size = if plan.issue != "" {
    @r.empty()
  } else {
    h("b", attrs().set("title", @format.thousands(plan.size) + " 字节"), [
      txt(byte_label(plan.size)),
    ])
  }
  let measure = div("project-size", [
    h("span", attrs().set("aria-live", "polite"), [
      glyph("Layers"),
      txt(label + " "),
      size,
    ]),
    if slim_possible {
      toggle("精简保存", compact, slim)
    } else {
      @r.empty()
    },
  ])
  fn save(template : Bool) -> Unit {
    let suffix = if template {
      "_template"
    } else if compact {
      "_compact"
    } else {
      ""
    }
    let out = (plan.save)(template, io.base + suffix + ".adcproj")
    if out.issue != "" {
      warn(out.issue)
      return
    }
    (io.notify)(
      "已保存" +
      (if template {
        "模板"
      } else if compact {
        "精简工程"
      } else {
        "工程"
      }) +
      " · " +
      byte_label(out.size),
    )
  }
  let full = cls("button primary")
    .set("disabled", plan.issue != "")
    .set("onClick", fn() { save(false) })
  let template = cls("button")
    .set("disabled", !io.captured)
    .set("onClick", fn() { save(true) })
  let actions = div("lab-actions", [
    h("button", full, [
      glyph("Download"),
      txt(if compact { "保存精简工程" } else { "保存工程" }),
    ]),
    h("button", template, [glyph("Layers"), txt("保存模板")]),
  ])
  let msg = if compact {
    "精简工程只保留当前码流、时间戳与设置。其他码流、原始文件、PVT 结果、实验室输入和性能地图设置将省略。重新取样时需另选原始文件。"
  } else {
    "完整工程包含当前会话的码流、原始文件、PVT 结果、取样与绘图设置、SAR 和 NS-SAR 设计，以及性能地图的设计点和筛选条件。内置示例按需重建。"
  }
  @r.fragment([
    measure,
    project_error(plan.issue),
    actions,
    note(
      msg +
      "工程未经加密。模板只保存配置，导入波形后可用。",
    ),
  ])
}

///|
fn project_preview(
  v : LoadPreview,
  busy : Bool,
  apply : () -> Unit,
  cancel : () -> Unit,
) -> @r.Node {
  let label = if v.template {
    "分析模板"
  } else if v.compact {
    "精简工程"
  } else {
    "完整工程"
  }
  div("code-read", [
    plain("strong", label + " · " + v.label),
    plain(
      "p", "加载后将替换当前会话。请先保存需要保留的数据。",
    ),
    h("button", cls("button").set("disabled", busy).set("onClick", apply), [
      txt(
        if v.template {
          "选择波形并应用模板"
        } else {
          "恢复工程"
        },
      ),
    ]),
    h("button", cls("plain").set("disabled", busy).set("onClick", cancel), [
      txt("取消加载"),
    ]),
  ])
}

///|
#export_name("projectDialog")
pub fn project_dialog(io : ProjectDialog) -> @r.Node {
  let chooser = @r.element_ref()
  let replace = @r.element_ref()
  let empty : LoadPreview? = None
  let (pending, preview) = @r.use_state(empty)
  let (busy, wait_for) = @r.use_state(false)
  let (error, warn) = @r.use_state("")
  let (compact, slim) = @r.use_state(false)
  let generation = @r.use_ref(0)
  let cancel = @r.use_ref(fn() { () })
  let plan = @r.memo_all([io.origin, @r.dep(io.source), @r.dep(compact)], fn() {
    (io.prepare)(compact)
  })
  fn reset() -> Unit {
    generation.current += 1
    (cancel.current)()
    warn("")
    wait_for(false)
    preview(None)
  }
  fn load(f : @r.File) -> Unit {
    reset()
    wait_for(true)
    let key = generation.current
    (io.open)(
      f,
      fn(v) {
        if generation.current == key {
          preview(Some(v))
          wait_for(false)
        }
      },
      fn(issue) {
        if generation.current == key {
          warn("打开失败。" + issue)
          wait_for(false)
        }
      },
    )
  }
  @r.effect_on([@r.dep(io.file)], fn() {
    if io.file is Some(f) {
      load(f)
    }
    fn() {
      generation.current += 1
      (cancel.current)()
    }
  })
  fn swap(f : @r.File) -> Unit {
    if busy {
      return
    }
    generation.current += 1
    let key = generation.current
    wait_for(true)
    warn("")
    cancel.current = (io.replace)(f, pending, fn(issue) {
      if generation.current == key {
        wait_for(false)
        warn(issue)
      }
    })
  }
  let controls = div("records-head", [
    plain("h3", record_title(io.source)),
    h("button", cls("plain").set("disabled", busy).set("onClick", io.manage), [
      txt("管理会话数据"),
    ]),
  ])
  let size = ticks_text(io.source.samples.length()) +
    " 个样本 · " +
    frequency(io.fs) +
    " · FFT " +
    ticks_text(io.n) +
    " 点"
  let header = wrap("div", [controls, note(size)])
  let dirty = if io.dirty > 0 {
    h("p", cls("hint warning"), [
      txt(
        "有 " +
        io.dirty.to_string() +
        " 组波形的 FFT 设置尚未应用。工程和模板只保存上次已应用的参数。",
      ),
    ])
  } else {
    @r.empty()
  }
  let file = attrs()
    .set("type", "file")
    .set("hidden", true)
    .set("aria-label", "选择工程文件")
    .set("accept", ".adcproj")
    .set("ref", chooser)
    .set("onChange", fn(e : @r.Event) { if e.file() is Some(f) { load(f) } })
  let wave = attrs()
    .set("type", "file")
    .set("hidden", true)
    .set("aria-label", "选择替换波形")
    .set("ref", replace)
    .set("onChange", fn(e : @r.Event) { if e.file() is Some(f) { swap(f) } })
  let open = cls("button")
    .set("disabled", busy)
    .set("onClick", fn() { chooser.current.click() })
  let other = cls("button")
    .set("disabled", !io.captured || busy)
    .set("onClick", fn() { replace.current.click() })
  let actions = div("lab-actions", [
    h("button", open, [glyph("FolderOpen"), txt("打开工程或模板")]),
    if pending is None {
      h("button", other, [glyph("FileInput"), txt("替换波形")])
    } else {
      @r.empty()
    },
  ])
  let loading = match pending {
    None => @r.empty()
    Some(v) =>
      project_preview(
        v,
        busy,
        fn() {
          if v.template {
            replace.current.click()
          } else {
            (io.restore)(v.snapshot)
          }
        },
        reset,
      )
  }
  div("stack project-files", [
    header,
    dirty,
    project_plan(io, plan, compact, slim, warn),
    h("input", file, []),
    h("input", wave, []),
    actions,
    note(
      "支持拖入 .adcproj。替换时按信号名匹配列，沿用本次取样和 FFT 设置。",
    ),
    if busy {
      wrap("progress", [])
    } else {
      @r.empty()
    },
    loading,
    project_error(error),
  ])
}
