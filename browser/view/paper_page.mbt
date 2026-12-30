///|
pub(all) struct PaperJob {
  a : Measurement
  source : Recording
  sources : FixedArray[Recording]
  group : FixedArray[PrintTrace]
  initialBatch : Bool
  initial : FixedArray[@r.Opaque]
  token : (Recording) -> @r.Opaque
  rate : (Recording) -> Double
  valid : (Recording) -> Bool
  trace : (Recording, String) -> PrintTrace
  download : (String, String, String, Double, Double, Int32) -> Unit
}

///|
fn figure_candidates(io : PaperJob) -> FixedArray[Recording] {
  let list : Array[Recording] = []
  for s in io.sources {
    if !@r.same(io.source, s) &&
      (io.a.p.fs / (io.rate)(s) - 1.0).abs() < 1.0e-8 &&
      (io.valid)(s) {
      list.push(s)
    }
  }
  FixedArray::from_array(list[:])
}

///|
fn paper_compare(
  io : PaperJob,
  options : FixedArray[Recording],
  selected : FixedArray[Recording],
  choose : (FixedArray[@r.Opaque]) -> Unit,
) -> @r.Node {
  let buttons = FixedArray::makei(options.length(), fn(i) {
    let s = options[i]
    let on = selected.iter().any(fn(k) { @r.same(k, s) })
    fn click() -> Unit {
      let ids : Array[@r.Opaque] = []
      for other in selected {
        if !@r.same(s, other) {
          ids.push((io.token)(other))
        }
      }
      if !on {
        ids.push((io.token)(s))
      }
      choose(FixedArray::from_array(ids[:]))
    }
    let props = cls(if on { "button sm primary" } else { "button sm " })
      .set("key", i)
      .set("aria-pressed", on)
      .set("disabled", selected.length() >= 5 && !on)
      .set("onClick", click)
    h("button", props, [txt(record_title(s))])
  })
  let add = if options.length() == 0 {
    h("a", attrs().set("href", "#fft"), [txt("导入其他工况")])
  } else {
    @r.empty()
  }
  panel_view(
    "叠加会话数据",
    [
      note(
        "沿用当前 FFT 参数，仅列出采样率一致、样本充足的数据。最多叠加 5 条对照曲线。",
      ),
      div("lab-actions", [@r.fragment(buttons), add]),
    ],
    mark="Layers",
    extra="lab-compare",
  )
}

///|
#export_name("paperPage")
pub fn paper_page(io : PaperJob) -> @r.Node {
  let (group, toggle_group) = @r.use_state(
    io.initialBatch && io.group.length() > 0,
  )
  let batch = group && io.group.length() > 0
  let options = @r.memo_all([@r.dep(io.a), @r.dep(io.sources)], fn() {
    figure_candidates(io)
  })
  let (keys, choose) = @r.use_state(io.initial)
  // Symbols survive a rename without retaining the old sample buffers.
  let selected = @r.memo_all([@r.dep(options), @r.dep(keys)], fn() {
    let live : Array[Recording] = []
    for key in keys {
      for s in options {
        if @r.same((io.token)(s), key) {
          live.push(s)
          break
        }
      }
    }
    FixedArray::from_array(live[:])
  })
  let traces = @r.memo_all(
    [@r.dep(io.a), @r.dep(selected), @r.dep(batch), @r.dep(io.group)],
    fn() {
      if batch {
        return io.group
      }
      FixedArray::makei(selected.length() + 1, fn(i) {
        if i == 0 {
          (io.trace)(io.source, "ADC")
        } else {
          (io.trace)(selected[i - 1], "Run " + (i + 1).to_string())
        }
      })
    },
  )
  let t = traces[0]
  let title = if batch {
    "PVT 叠加 · " + traces.length().to_string() + " 条曲线"
  } else {
    record_title(io.source)
  }
  let info = ticks_text(t.n) +
    " 点 · " +
    frequency(t.fs) +
    " · " +
    t.win +
    " · Times New Roman"
  let source = div("lab-source", [
    h("span", cls("lab-icon"), [glyph("Layers")]),
    wrap("div", [plain("strong", title), plain("small", info)]),
  ])
  let swap = if io.group.length() > 0 {
    toolbar_action(
      "button sm",
      "",
      if batch {
        "使用当前频谱"
      } else {
        "使用 PVT 曲线"
      },
      fn() { toggle_group(!batch) },
    )
  } else {
    @r.empty()
  }
  let back = h(
    "a",
    cls("button sm").set("href", if batch { "#pvt" } else { "#fft" }),
    [
      glyph("ArrowLeft"),
      txt(if batch { "返回批量分析" } else { "返回频谱分析" }),
    ],
  )
  let header = h("section", cls("card lab-bar"), [
    source,
    div("lab-actions", [swap, back]),
  ])
  let warning = if !batch && io.a.reason != "" {
    div("hint warning", [
      txt(io.a.reason + "，请先在频谱分析中检查基波与带宽。"),
    ])
  } else {
    @r.empty()
  }
  let editor = @r.render(journal_editor, { traces, download: io.download, })
  div("lab", [
    header,
    warning,
    editor,
    if batch {
      @r.empty()
    } else {
      paper_compare(io, options, selected, choose)
    },
  ])
}
