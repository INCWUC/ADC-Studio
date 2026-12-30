///|
pub(all) struct StudioHost {
  routes : FixedArray[Route]
  demos : FixedArray[Recording]
  defaults : StaticOptions
  version : String
  analyze : (Recording, Applied) -> Measurement
  renamed : (Recording, String) -> Recording
}

///|
pub(all) struct ProjectState {
  sources : FixedArray[Recording]
  active : Int32
  page : String
  range : FixedArray[Int32]?
  options : StaticOptions
  tools : @r.Props
}

///|
priv struct Incoming {
  record : Recording
  destination : String
}

///|
pub(all) struct Studio {
  nav : Navigation
  book : RecordSession
  a : Measurement
  options : StaticOptions
  setOptions : (StaticOptions) -> Unit
  revision : Int32
  session : Int32
  region : FixedArray[Int32]?
  clear : () -> Unit
  compare : Recording?
  setCompare : (Recording?) -> Unit
  incoming : Recording?
  selected : FixedArray[Int32]
  selectPapers : (FixedArray[Int32]) -> Unit
  traces : FixedArray[PrintTrace]
  batch : Bool
  pendingFiles : FixedArray[@r.File]?
  stage : (FixedArray[@r.File]) -> Unit
  consumed : () -> Unit
  publish : (FixedArray[PrintTrace]) -> Unit
  pick : (Recording) -> Unit
  switch_record : (Recording) -> Unit
  add : (Recording, String?) -> Unit
  rename : (Recording, String) -> Unit
  remove : (Recording?) -> Unit
  snapshot : (Bool, Bool) -> @r.Props
  restore : (ProjectState) -> Unit
  open_data : (Bool) -> Unit
  imported : (Recording) -> Unit
  apply_range : (Int32, Int32, String) -> Unit
  close : () -> Unit
}

///|
fn as_record(data : @r.Props) -> Recording = "%identity"

///|
fn as_settings(data : @r.Props) -> Applied = "%identity"

///|
/// Keep all format-specific acquisition fields and browser handles on
/// shallow copies. The active FFT parameters are persisted independently.
fn saved_record(
  s : Recording,
  p : Applied,
  changed : Bool,
  compact : Bool,
) -> Recording {
  let copy = @r.copy_fields(s)
  if compact {
    ignore(copy.unset("localFile"))
  }
  ignore(copy.set("params", p))
  if changed {
    ignore(copy.set("initialParams", s.params))
  } else {
    ignore(copy.unset("initialParams"))
  }
  as_record(copy)
}

///|
fn initial_record(s : Recording) -> Recording {
  let copy = @r.copy_fields(s).unset("initialParams")
  if s.initialParams is Some(original) {
    ignore(copy.set("params", original))
  }
  as_record(copy)
}

///|
fn workspace_snapshot(
  book : RecordSession,
  page : String,
  range : FixedArray[Int32]?,
  options : StaticOptions,
  template : Bool,
  compact : Bool,
) -> @r.Props {
  let selection = (book.snapshot)(template, compact, fn(s, params, changed) {
    saved_record(s, params, changed, compact)
  })
  let out = attrs().set("page", page).set("active", selection.active)
  if !template && range is Some(selected) {
    ignore(out.set("range", selected))
  }
  ignore(
    out.set("options", options).set("tools", saved_tools(template || compact)),
  )
  if compact {
    ignore(out.set("compact", true))
  }
  ignore(out.set("sources", selection.sources))
  if template && book.src.capture is Some(capture) {
    let warnings : FixedArray[String] = []
    let setup = @r.copy_fields(capture).set("warnings", warnings)
    for
      key in [
        "start", "end", "minPeriod", "maxPeriod", "deltaPct", "near", "count", "rawCount",
        "maxGap",
      ] {
      ignore(setup.set(key, 0))
    }
    ignore(
      out.set(
        "template",
        attrs().set("capture", setup).set("params", book.config),
      ),
    )
  }
  out
}

///|
/// Keep one active record and one draft per record across all tool pages.
/// File reading and rendering are delegated to the browser adapters.
#export_name("useStudio")
pub fn use_studio(io : StudioHost) -> Studio {
  let (options, set_options) = @r.use_state(io.defaults)
  let no_region : FixedArray[Int32]? = None
  let (region, set_region) = @r.use_state(no_region)
  let book = use_records(io.demos)
  let empty : Incoming? = None
  let (pending, hold) = @r.use_state(empty)
  let no_traces : FixedArray[PrintTrace] = []
  let (traces, set_traces) = @r.use_state(no_traces)
  let no_files : FixedArray[@r.File]? = None
  let (files, stage) = @r.use_state(no_files)
  let (batch, set_batch) = @r.use_state(false)
  let no_compare : Recording? = None
  let (compare, set_compare) = @r.use_state(no_compare)
  let nav = use_navigation(io.routes, io.version, fn(id) {
    if id != "paper" {
      set_batch(false)
    }
    hold(None)
  })
  let (revision, refresh) = @r.use_state(0)
  let (session, reload) = @r.use_state(0)
  let no_papers : FixedArray[Int32] = []
  let (selected, select) = @r.use_state(no_papers)
  let analysis = @r.memo_all([@r.dep(book.src), @r.dep(book.config)], fn() {
    (io.analyze)(book.src, book.config)
  })
  fn close() -> Unit {
    (nav.show)("")
    hold(None)
    (nav.pass)(None)
  }
  fn loaded(s : Recording) -> Unit {
    (nav.notify)(
      "已加载 " +
      record_title(s) +
      " · " +
      ticks_text(s.samples.length()) +
      " 个样本",
    )
  }
  fn activate(s : Recording) -> Unit {
    set_region(None)
    let bits = Int32::max(2, Int32::min(16, s.bits.unwrap_or(options.bits)))
    set_options({ ..options, bits, known: false, })
    refresh(revision + 1)
    set_compare(None)
  }
  fn pick(s : Recording) -> Unit {
    (book.pick)(s)
    activate(s)
  }
  fn store(s : Recording, destination : String, replace : Recording?) -> Unit {
    guard (book.add)(s, replace) is Some(next) else {
      hold(Some({ record: s, destination, }))
      (nav.pass)(None)
      (nav.show)("records")
      return
    }
    activate(next)
    close()
    set_batch(false)
    @r.navigate(destination)
    @r.top()
    loaded(next)
  }
  fn remove(s : Recording?) -> Unit {
    if pending is Some(incoming) {
      if s is Some(old) {
        store(incoming.record, incoming.destination, Some(old))
      }
      return
    }
    let next = (book.remove)(s)
    let current = next.sources[next.active]
    if !@r.same(current, book.src) {
      activate(current)
    } else if compare is Some(other) &&
      !next.sources.iter().any(fn(item) { @r.same(item, other) }) {
      set_compare(None)
    }
  }
  fn rename(s : Recording, name : String) -> Unit {
    let next = (io.renamed)(s, name)
    (book.rename)(s, next)
    if compare is Some(active) && @r.same(active, s) {
      set_compare(Some(next))
    }
  }
  fn restore(state : ProjectState) -> Unit {
    load_tools(state.tools)
    let restored = FixedArray::makei(state.sources.length(), fn(i) {
      initial_record(state.sources[i])
    })
    let applied = FixedArray::makei(state.sources.length(), fn(i) {
      state.sources[i].params
    })
    let current = (book.restore)(restored, applied, state.active)
    activate(current)
    set_region(state.range)
    set_options(state.options)
    set_traces([])
    set_batch(false)
    stage(None)
    reload(session + 1)
    close()
    @r.navigate(find_page(io.routes, state.page).id)
    loaded(current)
  }
  fn apply_range(start : Int32, end : Int32, page : String) -> Unit {
    if !@session.valid_region(
        start.to_double(),
        end.to_double(),
        book.src.samples.length(),
      ) {
      return
    }
    if page == "fft" {
      let params = @r.copy_fields(book.config)
        .set("start", start)
        .set("n", end - start)
        .set("frames", 1)
      (book.apply)(as_settings(params))
    } else {
      set_region(Some([start, end]))
      if options.mode == "dc" {
        set_options({ ..options, mode: "ramp", })
      }
    }
    @r.navigate(page)
  }
  let incoming = match pending {
    Some(x) => Some(x.record)
    None => None
  }
  {
    nav,
    book,
    a: analysis,
    options,
    revision,
    session,
    region,
    compare,
    incoming,
    selected,
    traces,
    batch,
    pendingFiles: files,
    stage: fn(files) { stage(Some(files)) },
    consumed: fn() { stage(None) },
    setOptions: set_options,
    clear: fn() { set_region(None) },
    selectPapers: select,
    setCompare: set_compare,
    publish: fn(rows) {
      set_traces(rows)
      set_batch(true)
      @r.navigate("paper")
    },
    pick,
    switch_record: fn(s) {
      pick(s)
      close()
      if !nav.tools {
        @r.navigate("fft")
      }
    },
    add: fn(s, destination) { store(s, destination.unwrap_or("fft"), None) },
    rename,
    remove,
    restore,
    close,
    apply_range,
    snapshot: fn(template, compact) {
      workspace_snapshot(book, nav.tab.id, region, options, template, compact)
    },
    open_data: fn(again) {
      (nav.pass)(if again { book.src.localFile } else { None })
      (nav.show)("import")
    },
    imported: fn(s) {
      let id = nav.tab.id
      store(
        s,
        if nav.tools || id == "delay" || id == "pvt" {
          id
        } else {
          "fft"
        },
        None,
      )
    },
  }
}
