///|
priv struct TimeOptions {
  mode : (String) -> Unit
  full : () -> Unit
  base : Int32
  radix : (Int32) -> Unit
  marks : Bool
  mark : (Bool) -> Unit
}

///|
fn scope_tools(o : ScopeTools, p : TimeOptions) -> @r.Node {
  let choice = segments(
    [("cursor", "游标"), ("pan", "平移"), ("box", "框选")],
    o.mode,
    p.mode,
  )
  fn action(name : String, mark : String, run : () -> Unit) -> @r.Node {
    h(
      "button",
      cls("scope-btn")
      .set("title", name)
      .set("aria-label", name)
      .set("onClick", run),
      [glyph(mark)],
    )
  }
  fn change(scale : Double) -> Unit {
    let t = o.f.window
    (o.zoom)(t.a + (1.0 - scale) * t.span() / 2.0, t.span() * scale)
  }
  let actions = div("lab-actions", [
    action("放大", "ZoomIn", fn() { change(0.5) }),
    action("缩小", "ZoomOut", fn() { change(2.0) }),
    action("复位", "RotateCcw", o.reset),
    action("全屏", "Maximize", p.full),
  ])
  let radix = selector(
    "总线进制",
    [("10", "十进制"), ("16", "十六进制"), ("2", "二进制")],
    p.base.to_string(),
    fn(s) { (p.radix)(numeric_value(s).to_int()) },
  )
  div("scope-bar scope-tools", [
    choice,
    actions,
    radix,
    toggle("采样线", p.marks, p.mark),
  ])
}

///|
fn scope_readouts(
  o : ScopeTools,
  mode : (String) -> Unit,
  n : Int32,
  domain : @wave.Interval,
) -> @r.Node {
  let t = o.f.window
  let dt = o.ab.span().abs()
  fn cursor(i : Int32, v : Double) -> @r.Node {
    let style = "cursor-btn " +
      (if i == 0 { "a" } else { "b" }) +
      (if o.active == i { " is-on" } else { "" })
    toolbar_action(
      style,
      "",
      (if i == 0 { "A　" } else { "B　" }) + scope_time(v),
      fn() {
        (o.pick)(i)
        mode("cursor")
      },
    )
  }
  div("scope-bar scope-readouts", [
    cursor(0, o.ab.a),
    cursor(1, o.ab.b),
    plain("span", "Δt " + scope_time(dt)),
    plain(
      "span",
      "1/Δt " + (if dt == 0.0 { "—" } else { frequency(1.0 / dt) }),
    ),
    plain("span", ticks_text(n) + " 点"),
    toolbar_action("scope-btn", "", "上一段", fn() {
      (o.zoom)(t.a - t.span() * 0.9, t.span())
    }),
    toolbar_action("scope-btn", "", "下一段", fn() {
      (o.zoom)(t.a + t.span() * 0.9, t.span())
    }),
    toolbar_action("scope-btn", "", "全览", fn() {
      (o.zoom)(domain.a, domain.span())
    }),
  ])
}

///|
fn wave_header(
  io : ScopePage,
  count : Int32,
  expand : () -> Unit,
  dark : Bool,
  tint : (Bool) -> Unit,
) -> @r.Node {
  let source = div("lab-source", [
    h("span", cls("lab-icon"), [glyph("SlidersHorizontal")]),
    wrap("div", [
      plain("strong", io.signal + " · " + frequency(io.fs)),
      plain(
        "small",
        ticks_text(io.output.lane.v.length()) +
        " 个取样点 · " +
        io.sampling,
      ),
    ]),
  ])
  let controls = div("lab-actions", [
    toolbar_action("button sm", "", "EOC 示例", io.demo),
    toolbar_action(
      "button sm",
      "",
      "通道设置 · " + count.to_string(),
      expand,
    ),
    toolbar_action(
      "button sm",
      if dark {
        "Sun"
      } else {
        "Moon"
      },
      if dark {
        "浅色"
      } else {
        "深色"
      },
      fn() { tint(!dark) },
    ),
  ])
  div("card lab-bar", [source, controls])
}

///|
fn scope_channels(
  all : FixedArray[ScopeSignal],
  hidden : FixedArray[Int32],
  hide : (FixedArray[Int32]) -> Unit,
) -> @r.Node {
  let items = FixedArray::makei(all.length(), fn(i) {
    let l = all[i]
    let visible = !hidden.iter().any(fn(k) { k == l.id })
    fn toggle_lane() -> Unit {
      let next : Array[Int32] = []
      for k in hidden {
        if k != l.id {
          next.push(k)
        }
      }
      if visible {
        next.push(l.id)
      }
      hide(FixedArray::from_array(next[:]))
    }
    let p = attrs()
      .set("type", "checkbox")
      .set("disabled", l.id == -1)
      .set("checked", visible)
      .set("onChange", toggle_lane)
    h("label", cls("code-option").set("key", l.id), [
      h("input", p, []),
      txt(l.name),
    ])
  })
  panel_view("显示通道", [div("lab-actions", items)])
}

///|
#export_name("timeScope")
pub fn time_scope(io : ScopePage) -> @r.Node {
  let size = @r.use_size()
  let outer = @r.element_ref()
  let empty : FixedArray[ScopeSignal] = []
  let (raw, set_raw) = @r.use_state(empty)
  let none : FixedArray[Int32] = []
  let (hidden, hide) = @r.use_state(none)
  let (failure, warn) = @r.use_state("")
  let (loaded, ready) = @r.use_state(!io.has_file)
  @r.effect_on([io.source, @r.dep(io.output)], fn() {
    set_raw(empty)
    hide(none)
    ready(!io.has_file)
    warn("")
    if !io.has_file {
      return fn() { () }
    }
    (io.read)(
      fn(lanes) {
        set_raw(lanes)
        hide(
          FixedArray::makei(Int32::max(0, lanes.length() - 5), fn(i) {
            lanes[i + 5].id
          }),
        )
        ready(true)
      },
      fn(problem) {
        warn(problem)
        ready(true)
      },
    )
  })
  let all = @r.memo_all([@r.dep(raw), @r.dep(io.output)], fn() {
    FixedArray::makei(raw.length() + 1, fn(i) {
      if i == 0 {
        io.output
      } else {
        raw[i - 1]
      }
    })
  })
  let signals = @r.memo_all([@r.dep(all), @r.dep(hidden)], fn() {
    let visible : Array[ScopeSignal] = []
    for l in all {
      if !hidden.iter().any(fn(id) { id == l.id }) {
        visible.push(l)
      }
    }
    FixedArray::from_array(visible[:])
  })
  let data = @r.memo(raw, fn() {
    FixedArray::makei(raw.length(), fn(i) { raw[i].lane })
  })
  let output = io.output.lane
  let dt = 1.0 / io.fs
  let domain = output.domain(data).unwrap()
  let initial = output.initial_window(io.start, io.fs, io.edge).unwrap()
  let (window, set_window) = @r.use_state(initial)
  let (ab, select) = @r.use_state(
    output.initial_cursors(io.start, io.edge).unwrap(),
  )
  let (dark, tint) = tool("scope-dark", true)
  let (marks, mark) = tool("scope-marks", true)
  let (base, radix) = tool("scope-base", 10)
  let (mode, tool_mode) = @r.use_state("cursor")
  let (show, expand) = @r.use_state(false)
  let (active, pick) = @r.use_state(0)
  let count = signals.length()
  let f = time_frame(size.size.width, window, count)
  let lines = @r.memo_all(
    [
      @r.dep(signals),
      @r.dep(f.width),
      @r.dep(window),
      @r.dep(base),
      @r.dep(dark),
      @r.dep(io.bits),
    ],
    fn() {
      @r.fragment(
        FixedArray::makei(count, fn(i) {
          scope_trace(f, signals[i], i, io.bits, base, dark)
        }),
      )
    },
  )
  let o : ScopeTools = {
    f,
    ab,
    mode,
    active,
    pick,
    select,
    reset: fn() { set_window(initial) },
    zoom: fn(lo, len) { set_window(domain.zoom(lo, len, dt)) },
  }
  let options : TimeOptions = {
    mode: tool_mode,
    base,
    radix,
    marks,
    mark,
    full: fn() {
      outer.current.toggle_fullscreen(fn() {
        warn("当前浏览器无法切换全屏，请检查浏览器权限。")
      })
    },
  }
  let range = output.between(ab, dt)
  let style = "card scope-box" + (if dark { " scope-dark" } else { "" })
  let plot = h("div", cls(style).set("ref", outer), [
    scope_tools(o, options),
    scope_surface(size.node, o, lines, output, marks, domain),
    scope_readouts(o, tool_mode, range.end - range.start, domain),
  ])
  div("stack scope-view", [
    wave_header(io, count, fn() { expand(!show) }, dark, tint),
    if failure != "" {
      div("hint warning", [txt(failure)])
    } else {
      @r.empty()
    },
    if loaded {
      @r.empty()
    } else {
      wrap("progress", [])
    },
    if show {
      scope_channels(all, hidden, hide)
    } else {
      @r.empty()
    },
    plot,
    scope_send(io, signals, range, select),
    measure_cursors(io, signals, data, ab, base, range.near),
  ])
}
