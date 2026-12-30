///|
pub(all) struct PrintTrace {
  name : String
  n : Int32
  win : String
  sndr : Double
  label : String
  fs : Double
  osr : Double
  df : Double
  spectrum : FixedArray[Double]
  tones : FixedArray[@dsp.Tone]
  spur : Int32
  correction : Double
}

///|
priv struct PublicationGraphic {
  page : @figure.Scene?
  svg : String
  error : String
}

///|
fn journal_figure(
  records : FixedArray[PrintTrace],
  o : @figure.Style,
  names : FixedArray[String],
  colors : FixedArray[String?],
) -> PublicationGraphic {
  let traces : FixedArray[@figure.Trace] = FixedArray::makei(records.length(), fn(
    i,
  ) {
    let t = records[i]
    let name = names[i].trim().to_owned()
    {
      label: if name == "" {
        t.label
      } else {
        name
      },
      color: saved_ink(colors, i),
      fs: t.fs,
      osr: t.osr,
      df: t.df,
      spectrum: t.spectrum,
      tones: t.tones,
      spur: t.spur,
      correction: t.correction,
    }
  })
  match
    @figure.spectrum(traces, o, false, fn(v) {
      decimal(@format.significant(v, 6))
    }) {
    Err(error) => { page: None, svg: "", error, }
    Ok(page) =>
      { page: Some(page), svg: page.svg(false, fixed_coord), error: "", }
  }
}

///|
fn journal_preview(
  img : PublicationGraphic,
  o : @figure.Style,
  dpi : Int32,
  dots : (Int32) -> Unit,
  jump : () -> Unit,
  save : (String) -> Unit,
) -> @r.Node {
  let sheet = if img.page is Some(_) {
    // Only SVG produced by the typed scene serializer, which escapes
    // labels and validates colors, may be used as markup here.
    let style = attrs().set("--page-ratio", o.width / o.height)
    h(
      "div",
      cls("paper-sheet")
      .set("style", style)
      .set("dangerouslySetInnerHTML", attrs().set("__html", img.svg)),
      [],
    )
  } else {
    h("div", cls("error-text").set("role", "alert"), [txt(img.error)])
  }
  fn export_button(name : String, ext : String) -> @r.Node {
    let style = if ext == "pdf" { "button primary sm" } else { "button sm" }
    h(
      "button",
      cls(style)
      .set("disabled", img.page is None)
      .set("onClick", fn() { save(ext) }),
      [glyph("Download"), txt(name)],
    )
  }
  let controls = div("lab-actions", [
    export_button("矢量 PDF", "pdf"),
    export_button("矢量 SVG", "svg"),
    export_button("高清 PNG", "png"),
    selector(
      "PNG 分辨率",
      [("300", "300 dpi"), ("600", "600 dpi")],
      dpi.to_string(),
      fn(s) { dots(numeric_value(s).to_int()) },
    ),
  ])
  let size = div("paper-size", [
    h("span", cls("lab-tag"), [
      txt(decimal(o.width) + " × " + decimal(o.height) + " mm"),
    ]),
    toolbar_action("plain jump-paper", "SlidersHorizontal", "设置", jump),
  ])
  panel_view(
    "图稿预览",
    [
      sheet,
      note(
        "标注首条曲线可分离的 F1、HD2、HD3 和带内最大杂散 Spur。纵轴显示逐频点电平，曲线按显示列保留极值。",
      ),
      controls,
    ],
    mark="FileImage",
    extra="figure-preview",
    action=size,
  )
}

///|
priv struct JournalEditor {
  traces : FixedArray[PrintTrace]
  download : (String, String, String, Double, Double, Int32) -> Unit
}

///|
priv struct TraceNames {
  traces : FixedArray[PrintTrace]
  labels : FixedArray[String]
}

///|
fn journal_editor(io : JournalEditor) -> @r.Node {
  let editor = @r.element_ref()
  let traces = io.traces
  let t = traces[0]
  let initial = @figure.initial_style(t.fs, t.osr)
  let (o, set) = tool("paper-style", initial)
  let (dpi, dots) = tool("paper-dpi", 600)
  let empty : FixedArray[String?] = []
  let (colors, set_colors) = tool("paper-colors", empty)
  let labels = @r.memo(traces, fn() {
    FixedArray::makei(traces.length(), fn(i) { traces[i].label })
  })
  let starting : TraceNames = { traces, labels, }
  let (names, rename) = @r.use_state(starting)
  @r.sync(traces, fn() { rename(starting) })
  let live = if @r.same(names.traces, traces) { names.labels } else { labels }
  let fig = @r.memo_all(
    [@r.dep(traces), @r.dep(o), @r.dep(colors), @r.dep(live)],
    fn() { journal_figure(traces, o, live, colors) },
  )
  fn download(ext : String) -> Unit {
    guard fig.page is Some(scene) else { return }
    let data = if ext == "pdf" { scene.pdf(fixed_coord) } else { fig.svg }
    (io.download)(t.name, ext, data, o.width, o.height, dpi)
  }
  fn reset() -> Unit {
    set(initial)
    rename(starting)
    set_colors([])
    dots(600)
  }
  let controls = print_options(o, t.fs, set, reset, fn() {
    editor.current.scroll_to(".figure-preview")
  })
  let preview = journal_preview(
    fig,
    o,
    dpi,
    dots,
    fn() { editor.current.scroll_to(".lab-controls") },
    download,
  )
  let legend = journal_legend(
    traces,
    live,
    fn(labels) { rename({ traces, labels, }) },
    colors,
    set_colors,
    o.mono,
  )
  h("div", cls("lab-grid figure-grid").set("ref", editor), [
    controls,
    div("lab-stack", [preview, legend]),
  ])
}
