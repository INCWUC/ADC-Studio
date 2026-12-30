///|
extern "js" fn Field::truth(v : Field) -> Bool =
  #| v=>v===true

///|
extern "js" fn Field::file(v : Field) -> Bool =
  #| v=>v instanceof File

///|
extern "js" fn Field::trace_size(v : Field) -> Int32 =
  #| v=>v instanceof Float64Array?v.length:-1

///|
fn Field::or_number(v : Field, default_value : Double) -> Double {
  if v.missing() {
    default_value
  } else {
    v.number()
  }
}

///|
fn parameter_draft(p : Field) -> @dsp.Draft {
  let win = p.get("win").string()
  let width = @dsp.window_coefficients(win).length()
  {
    fs: p.get("fs").number(),
    n: p.get("n").number(),
    osr: p.get("osr").number(),
    start: p.get("start").number(),
    frames: p.get("frames").or_number(1),
    dcBins: p.get("dcBins").or_number(0),
    radius: p
    .get("radius")
    .or_number(if win == "Rectangular" { 0.0 } else { width.to_double() }),
    nh: p.get("nh").number(),
    manual: p.get("search").string() == "manual",
    fin: p.get("fin").number(),
  }
}

///|
fn valid_parameters(p : Field, available : Int32) -> Bool {
  let win = p.get("win").string()
  let width = @dsp.window_coefficients(win).length()
  if width == 0 ||
    !p.choice("search", ["all", "manual", "band"]) ||
    (!p.get("fin").missing() && !p.get("fin").number().is_finite()) {
    return false
  }
  let draft = parameter_draft(p)
  draft.issue(available) is None
}

///|
fn valid_capture_fields(c : Field) -> Bool {
  guard c.get("channels").array() is Some(channels) else { return false }
  if channels.length() > 64 ||
    !channels.iter().all(fn(s) { s.kind() == "string" }) ||
    c.get("method").kind() != "string" ||
    c.get("axis").kind() != "string" ||
    c.get("signal").kind() != "string" ||
    !c.get("warnings").strings() {
    return false
  }
  let s = c.get("settings")
  guard s.get("mapping").array() is Some(ids) else { return false }
  ids.iter().all(fn(i) { i.integer() }) &&
  s
  .get("mode")
  .any_of(["volt", "diff", "unsigned", "signed", "binary", "bits", "hex"]) &&
  s.get("sampling").any_of(["rows", "grid", "edge"]) &&
  c.finite([
    "count", "start", "end", "deltaPct", "minPeriod", "maxPeriod", "maxGap", "near",
  ]) &&
  s.finite([
    "fs", "phaseSec", "offset", "normalizedBy", "scale", "osr", "logic", "threshold",
  ]) &&
  s.integers(["bits", "skip", "stride", "index", "time", "clock"]) &&
  s.within("bits", 1, 32) &&
  s.get("fs").number() > 0.0 &&
  s.get("stride").number() >= 1.0
}

///|
fn valid_plan(v : Field, limit : Int32) -> Bool {
  valid_parameters(v.get("params"), limit) &&
  valid_capture_fields(v.get("capture"))
}

///|
fn valid_record(s : Field) -> Bool {
  let n = s.get("samples").trace_size()
  let times = s.get("times")
  let title = s.get("alias")
  s.get("name").string() != "" &&
  title.optional("string") &&
  title.string().length() <= 64 &&
  s.get("note").optional("string") &&
  s.get("demo").optional("boolean") &&
  s.get("example").optional("boolean") &&
  s.within("bits", 1, 32, integer=true) &&
  (s.get("localFile").missing() || s.get("localFile").file()) &&
  n > 0 &&
  (times.missing() || times.trace_size() == n) &&
  (s.get("capture").missing() || valid_capture_fields(s.get("capture"))) &&
  valid_parameters(s.get("params"), n) &&
  (
    s.get("initialParams").missing() ||
    valid_parameters(s.get("initialParams"), n)
  )
}

///|
fn valid_batch(tools : Field, limit : Int32) -> Bool {
  let params = tools.get("pvt-params")
  if !params.missing() &&
    (
      !params.get("n").integer() ||
      !params.finite(["fs", "osr"]) ||
      @dsp.window_coefficients(params.get("win").string()).length() == 0
    ) {
    return false
  }
  let bounds = tools.get("pvt-limits")
  if !bounds.missing() && !bounds.finite(["sndr", "sfdr", "enob"]) {
    return false
  }
  if !tools.get("pvt-auto").optional("boolean") ||
    !tools.choice("pvt-mode", ["auto", "template"]) {
    return false
  }
  let batch = tools.get("pvt-data")
  let mut entries : FixedArray[Field] = []
  if batch.kind() != "null" && !batch.missing() {
    guard batch.get("files").array() is Some(files) else { return false }
    guard batch.get("rows").array() is Some(rows) else { return false }
    if rows.length() > files.length() || !files.iter().all(fn(f) { f.file() }) {
      return false
    }
    let plan = batch.get("plan")
    let has_plan = !plan.missing() && plan.kind() != "null"
    if has_plan && !valid_plan(plan, limit) {
      return false
    }
    for i in 0..<rows.length() {
      let r = rows[i]
      if r.get("index").number() != i.to_double() ||
        r.get("name").kind() != "string" ||
        r.get("process").kind() != "string" ||
        !r.get("error").optional("string") {
        return false
      }
      let result = r.get("result")
      if result.kind() == "object" {
        if !has_plan {
          return false
        }
        // A failed spectral metric is represented by NaN after revival.
        for k in ["sndr", "sfdr", "enob", "snr", "thd", "fin", "level", "fs"] {
          if result.get(k).kind() != "number" {
            return false
          }
        }
      } else if !result.missing() && result.kind() != "null" {
        return false
      }
    }
    entries = rows
  }
  let traces = tools.get("pvt-traces")
  if traces.missing() {
    return true
  }
  guard traces.array() is Some(ids) else { return false }
  if ids.length() > 6 {
    return false
  }
  for i in ids {
    if !i.integer() ||
      i.number() < 0.0 ||
      i.number() >= entries.length().to_double() {
      return false
    }
    if entries[i.number().to_int()].get("result").kind() != "object" {
      return false
    }
  }
  true
}

///|
fn valid_presentation_options(t : Field) -> Bool {
  if !t.value_in("root-osr", [2, 4, 8, 16, 32, 64, 128]) ||
    !t.within("root-bits", 1, 16, integer=true) ||
    !t.within("ntf-level", -40, -0.5) ||
    !t.within("search-max", 1.1, 6) ||
    !t.value_in("paper-dpi", [300, 600]) ||
    !t.value_in("scope-base", [2, 10, 16]) ||
    !t.get("scope-dark").optional("boolean") ||
    !t.get("scope-marks").optional("boolean") {
    return false
  }
  let style = t.get("paper-style")
  if !style.missing() {
    if !style.finite([
        "width", "height", "line", "font", "left", "right", "low", "high", "zoomEnd",
      ]) {
      return false
    }
    for key in ["mono", "grid", "marks", "zoom", "psd", "log"] {
      if !style.get(key).optional("boolean") {
        return false
      }
    }
  }
  let colors = t.get("paper-colors")
  if !colors.missing() {
    guard colors.array() is Some(items) else { return false }
    if items.length() > 6 ||
      !items
      .iter()
      .all(fn(c) { c.kind() == "null" || @figure.valid_ink(c.string()) }) {
      return false
    }
  }
  let align = t.get("sar-align-options")
  align.missing() ||
  (
    align.integers(["clk", "vp", "vn", "bit", "skip"]) &&
    align.finite(["level", "delay"]) &&
    align.get("fall").kind() == "boolean"
  )
}

///|
fn valid_density(o : Field) -> Bool {
  if !o.get("mode").any_of(["ramp", "sine", "dc"]) ||
    !o.get("fit").any_of(["best", "end"]) ||
    !o.get("bits").integer() ||
    !o.within("bits", 2, 16) ||
    o.get("unit").kind() != "string" ||
    o.get("known").kind() != "boolean" ||
    !o.get("center").number().is_finite() {
    return false
  }
  for
    name in ["span", "peak", "inlLimit", "dnlLimit", "offsetLimit", "gainLimit"] {
    let v = o.get(name).number()
    if !v.is_finite() || v <= 0.0 {
      return false
    }
  }
  true
}

///|
/// Validate the small manifest before loading any raw payloads. The
/// imported document stays separate from the current live workspace.
#export_name("validProject")
pub fn valid_project(s : Field, blocks : Bool, limit : Int32) -> Bool {
  guard s.get("sources").array() is Some(sources) else { return false }
  let tools = s.get("tools")
  if s.get("page").kind() != "string" ||
    tools.kind() != "object" ||
    sources.length() > @session.RECORD_LIMIT + 3 ||
    !valid_density(s.get("options")) {
    return false
  }
  let compact = s.get("compact")
  if !compact.missing() && !compact.truth() {
    return false
  }
  let template = s.get("template")
  let templated = !template.missing()
  if templated && !valid_plan(template, limit) {
    return false
  }
  let active = s.get("active")
  if !templated &&
    (
      !active.integer() ||
      active.number() < 0.0 ||
      active.number() >= sources.length().to_double()
    ) {
    return false
  }
  let mut users = 0
  let mut has_file = false
  for src in sources {
    if !valid_record(src) {
      return false
    }
    if !src.get("demo").truth() {
      users += 1
    }
    if src.get("localFile").file() {
      has_file = true
    }
  }
  let mut has_lab = false
  for key in ["sar-training", "sar-validation", "sar-alignment"] {
    let file = tools.get(key)
    if !file.missing() && file.kind() != "null" {
      if !file.file() {
        return false
      }
      has_lab = true
    }
  }
  let batch = tools.get("pvt-data")
  let layout : @session.ProjectLayout = {
    records: sources.length(),
    users,
    active: if templated {
      -1
    } else {
      active.number().to_int()
    },
    template: templated,
    compact: compact.truth(),
    has_blocks: blocks,
    has_external: has_file,
    has_lab: has_lab || (!batch.missing() && batch.kind() != "null"),
    has_map: @session.map_keys().iter().any(fn(k) { !tools.get(k).missing() }),
  }
  if !layout.valid() {
    return false
  }
  let region = s.get("range")
  if !region.missing() {
    guard region.array() is Some(bounds) else { return false }
    if templated ||
      bounds.length() != 2 ||
      !@session.valid_region(
        bounds[0].number(),
        bounds[1].number(),
        sources[layout.active].get("samples").trace_size(),
      ) {
      return false
    }
  }
  valid_presentation_options(tools) &&
  valid_batch(tools, limit) &&
  valid_models(tools)
}
