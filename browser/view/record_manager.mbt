///|
pub(all) struct RecordManager {
  records : FixedArray[Recording]
  active : Recording
  pending : Recording?
  close : () -> Unit
  pick : (Recording) -> Unit
  remove : (Recording?) -> Unit
  rename : (Recording, String) -> Unit
  backup : () -> String
}

///|
fn byte_label(size : Double) -> String {
  if size >= 1.0e6 {
    quantity(size / 1.0e6) + " MB"
  } else if size >= 1.0e3 {
    quantity(size / 1.0e3) + " kB"
  } else {
    decimal(size) + " B"
  }
}

///|
fn record_usage(records : FixedArray[Recording]) -> (Double, Double) {
  let files : Array[@session.Allocation[@r.File]] = []
  let buffers : Array[@session.Allocation[FixedArray[Double]]] = []
  fn add(x : FixedArray[Double]) -> Unit {
    buffers.push({ handle: x, bytes: x.length().to_double() * 8.0, })
  }
  for s in records {
    if s.localFile is Some(file) {
      files.push({ handle: file, bytes: file.size, })
    }
    add(s.samples)
    if s.times is Some(t) {
      add(t)
    }
  }
  let file_size = @session.unique_size(
    FixedArray::from_array(files[:]),
    @r.same,
  )
  let sample_size = @session.unique_size(
    FixedArray::from_array(buffers[:]),
    @r.same,
  )
  (sample_size, file_size)
}

///|
extern "js" fn record_alias(s : Recording) -> String =
  #| s=>s.alias??""

///|
fn record_signal(s : Recording) -> String {
  match s.capture {
    Some(c) => c.signal
    None => ""
  }
}

///|
fn record_info(s : Recording, active : Bool) -> @r.Node {
  let sample_count = s.samples.length()
  let times = s.times.unwrap_or([])
  let bytes = (sample_count + times.length()).to_double() * 8.0 +
    (match s.localFile {
      Some(f) => f.size
      None => 0.0
    })
  let name = record_alias(s)
  let first = if name != "" && !name.has_prefix(s.name + " · ") {
    s.name + " · "
  } else {
    ""
  }
  let signal = record_signal(s)
  let second = if signal != "" { signal + " · " } else { "" }
  let rate = @report.captured_rate(times, s.params.fs)
  let summary = first +
    second +
    ticks_text(sample_count) +
    " 点 · " +
    frequency(rate) +
    " · " +
    byte_label(bytes)
  let label = h("strong", attrs().set("title", s.name), [
    if active {
      plain("em", "当前")
    } else {
      @r.empty()
    },
    txt(record_title(s)),
  ])
  div("record-info", [
    label,
    h("span", attrs().set("title", s.note), [txt(summary)]),
  ])
}

///|
priv struct RecordAction {
  target : Int32
  editing : Int32
  name : String
  type_name : (String) -> Unit
  edit : (Int32) -> Unit
  ask : (Int32) -> Unit
}

///|
fn record_question(
  io : RecordManager,
  ask : (Int32) -> Unit,
  s : Recording?,
) -> @r.Node {
  let label = if io.pending is Some(_) {
    "确认替换"
  } else if s is Some(_) {
    "确认移除"
  } else {
    "确认清空"
  }
  @r.fragment([
    toolbar_action("button sm", "", "取消", fn() { ask(-1) }),
    toolbar_action("button sm remove", "", label, fn() {
      ask(-1)
      (io.remove)(s)
    }),
  ])
}

///|
fn record_form(io : RecordManager, u : RecordAction, s : Recording) -> @r.Node {
  let labels = FixedArray::makei(io.records.length(), fn(i) {
    record_title(io.records[i])
  })
  let duplicate = @session.title_taken(labels, u.editing, s.name, u.name)
  let form = attrs().set("onSubmit", fn(e : @r.Event) {
    e.prevent_default()
    if !duplicate {
      (io.rename)(s, u.name.trim().to_owned())
      (u.edit)(-1)
    }
  })
  let input = attrs()
    .set("autoFocus", true)
    .set("value", u.name)
    .set("maxLength", 64)
    .set("aria-label", "数据别名")
    .set("placeholder", "留空恢复原名")
    .set("onChange", fn(e : @r.Event) { (u.type_name)(e.value()) })
  h("form", form, [
    h("input", input, []),
    h(
      "button",
      cls("plain").set("type", "button").set("onClick", fn() { (u.edit)(-1) }),
      [txt("取消")],
    ),
    h("button", cls("button sm primary").set("disabled", duplicate), [
      txt("保存别名"),
    ]),
    if duplicate {
      h("span", attrs().set("role", "alert"), [txt("此名称已在使用")])
    } else {
      @r.empty()
    },
  ])
}

///|
fn record_row(io : RecordManager, u : RecordAction, i : Int32) -> @r.Node {
  let s = io.records[i]
  let selected = u.target == i
  let active = @r.same(s, io.active)
  let pending = io.pending is Some(_)
  let controls = if u.editing == i {
    record_form(io, u, s)
  } else if selected {
    record_question(io, u.ask, Some(s))
  } else {
    let pick = if pending || active {
      @r.empty()
    } else {
      toolbar_action("plain", "", "切换", fn() { (io.pick)(s) })
    }
    let edit = if pending {
      @r.empty()
    } else {
      toolbar_action("plain", "", "改名", fn() {
        (u.ask)(-1)
        (u.edit)(i)
        (u.type_name)(record_alias(s))
      })
    }
    let remove = toolbar_action(
      "plain",
      "",
      if pending {
        "替换这组"
      } else {
        "移除"
      },
      fn() {
        (u.edit)(-1)
        (u.ask)(i)
      },
    )
    @r.fragment([pick, edit, remove])
  }
  h(
    "div",
    cls(if selected { "record chosen" } else { "record" }).set("key", i),
    [record_info(s, active), controls],
  )
}

///|
#export_name("recordManager")
pub fn record_manager(io : RecordManager) -> @r.Node {
  let (target, ask) = @r.use_state(-1)
  let (editing, edit) = @r.use_state(-1)
  let (message, tell) = @r.use_state("")
  let (name, type_name) = @r.use_state("")
  let a : RecordAction = { target, editing, name, type_name, edit, ask, }
  let n = io.records.length()
  let pending = io.pending is Some(_)
  let (sample_size, file_size) = record_usage(io.records)
  let header = div("records-head", [
    plain(
      "strong",
      "会话数据 " +
      n.to_string() +
      " / " +
      @session.RECORD_LIMIT.to_string(),
    ),
    plain(
      "span",
      "样本与时间轴 " +
      byte_label(sample_size) +
      "　源文件 " +
      byte_label(file_size),
    ),
  ])
  let meter = h(
    "div",
    cls("session-meter").set("aria-hidden", "true"),
    FixedArray::makei(@session.RECORD_LIMIT, fn(i) {
      h("i", cls(if i < n { "taken" } else { "" }).set("key", i), [])
    }),
  )
  let warning = match io.pending {
    Some(s) =>
      h("p", cls("hint warning"), [
        txt(
          "会话已满。要加入「" +
          s.name +
          "」，请先选一组旧数据替换。取消将保留现有数据。",
        ),
      ])
    None =>
      plain_note(
        "仅管理本次会话的波形。移除不会删除磁盘文件。大小按共享数据去重，不含内置示例和独立批量任务。",
      )
  }
  let empty = if n == 0 {
    h("p", cls("hint"), [
      txt(
        "还没有添加数据。导入波形或把仿真结果送到频谱分析后，可在这里管理。",
      ),
    ])
  } else {
    @r.empty()
  }
  let list = div(
    "record-list",
    FixedArray::makei(n, fn(i) { record_row(io, a, i) }),
  )
  let status = if message != "" {
    h("p", cls("small-note").set("role", "status"), [txt(message)])
  } else {
    @r.empty()
  }
  let actions = if target == -2 {
    @r.fragment([
      plain("span", "移除全部 " + n.to_string() + " 组会话数据？"),
      record_question(io, ask, None),
    ])
  } else {
    let backup = if n > 0 {
      toolbar_action("plain", "Download", "备份当前工程", fn() {
        let problem = (io.backup)()
        tell(
          if problem != "" {
            problem
          } else if pending {
            "已生成当前工程备份，待添加的数据未写入。"
          } else {
            "已生成当前工程备份。"
          },
        )
      })
    } else {
      @r.empty()
    }
    let clear = if !pending && n > 1 {
      toolbar_action("plain", "", "全部移除", fn() {
        edit(-1)
        ask(-2)
      })
    } else {
      @r.empty()
    }
    @r.fragment([
      backup,
      clear,
      toolbar_action(
        "button sm",
        "",
        if pending {
          "取消添加"
        } else {
          "完成"
        },
        io.close,
      ),
    ])
  }
  div("records", [
    header,
    meter,
    warning,
    empty,
    list,
    status,
    div("records-head", [actions]),
  ])
}
