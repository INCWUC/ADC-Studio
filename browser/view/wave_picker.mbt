///|
/// Browser handles for raw waveform containers. Their arrays stay in the
/// original file reader and are discarded as soon as a file is deselected.
pub(all) struct WaveData {
  name : String
  rows : Int32
}

///|
pub(all) struct FilePicker {
  data : WaveData?
  picker : (String, (() -> Unit)?) -> @r.Node
}

///|
priv struct ParseResult {
  file : @r.File
  data : WaveData?
  error : String
}

///|
#export_name("waveFile")
pub fn wave_file(
  file : @r.File?,
  update : (@r.File?) -> Unit,
  read : (@r.File, (WaveData) -> Unit, (String) -> Unit) -> Unit,
) -> FilePicker {
  let blank : ParseResult? = None
  let (parsed, keep) = @r.use_state(blank)
  let input = @r.element_ref()
  @r.effect_on([@r.dep(file)], fn() {
    keep(None)
    guard file is Some(f) else { return fn() { () } }
    let mut live = true
    read(
      f,
      fn(d) { if live { keep(Some({ file: f, data: Some(d), error: "", })) } },
      fn(error) { if live { keep(Some({ file: f, data: None, error, })) } },
    )
    fn() { live = false }
  })
  let (data, message) = match (file, parsed) {
    (Some(f), Some(r)) if @r.same(f, r.file) => (r.data, r.error)
    (Some(_), _) => (None, "正在读取文件…")
    _ => (None, "")
  }
  fn picker(title : String, changed : (() -> Unit)?) -> @r.Node {
    fn select(value : @r.File?) -> Unit {
      update(value)
      if changed is Some(reset) {
        reset()
      }
    }
    let properties = attrs()
      .set("hidden", true)
      .set("type", "file")
      .set("ref", input)
      .set("aria-label", title)
      .set("accept", ".csv,.txt,.tsv,.vcsv,.mat")
      .set("onChange", fn(e : @r.Event) {
        if e.file() is Some(f) {
          select(Some(f))
        }
      })
    let button = toolbar_action(
      "button sm",
      if file is Some(_) {
        "FileCheck2"
      } else {
        "Upload"
      },
      title,
      fn() { input.current.click() },
    )
    let clear = match file {
      None => @r.empty()
      Some(f) => {
        let props = cls("plain")
          .set("title", f.name)
          .set("aria-label", "移除" + title)
          .set("onClick", fn() { select(None) })
        h("button", props, [plain("span", f.name), glyph("X")])
      }
    }
    let warning = if message == "" {
      @r.empty()
    } else {
      h("div", cls("error-text").set("role", "alert"), [txt(message)])
    }
    div("sar-picker", [h("input", properties, []), button, clear, warning])
  }
  { data, picker, }
}
