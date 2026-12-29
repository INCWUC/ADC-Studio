///|
priv struct RootEditor {
  design : @shaping.Design
  selected : Int32
  choose : (Int32) -> Unit
  change : (@shaping.Design) -> Unit
}

///|
fn RootEditor::at(self : RootEditor, i : Int32) -> @shaping.Root {
  let n = self.design.zeros.length()
  if i >= n {
    self.design.poles[i - n]
  } else {
    self.design.zeros[i]
  }
}

///|
fn RootEditor::update(
  self : RootEditor,
  i : Int32,
  x : Double,
  y : Double,
) -> Unit {
  (self.change)(
    self.design.edit_root(i, x, y, fn(v) { numeric_value(@format.short(v, 3)) }),
  )
}

///|
fn snap_root(x : Double) -> Double {
  let near = (x + 0.5).floor()
  if (x - near).abs() < 0.018 {
    near
  } else {
    x
  }
}

///|
fn root_plane(editor : RootEditor) -> @r.Node {
  let plane = @r.element_ref()
  let drag = @r.use_ref(-1)
  let n = editor.design.zeros.length()
  fn moving(e : @r.Event) -> Unit {
    if drag.current < 0 {
      return
    }
    guard plane.current.local_point(e) is Some(pt) else { return }
    editor.update(
      drag.current,
      snap_root((pt.x - 148.0) / 100.0),
      snap_root((148.0 - pt.y) / 100.0),
    )
  }
  let stop = fn() { drag.current = -1 }
  let style = cls("root-svg")
    .set("ref", plane)
    .set("viewBox", "0 0 296 296")
    .set("onPointerMove", moving)
    .set("onPointerUp", stop)
    .set("onPointerCancel", stop)
    .set("onLostPointerCapture", stop)
    .set("aria-label", "可拖动零极点的 Z 平面")
    .set("role", "img")
  let grid : Array[@r.Node] = []
  for k in 1..<=5 {
    let p = attrs()
      .set("key", "grid" + k.to_string())
      .set("fill", "none")
      .set("stroke", if k == 4 { "#6380a9" } else { "#2d405d" })
      .set("strokeDasharray", if k == 4 { "" } else { "3 4" })
    grid.push(dot(148, 148, 25.0 * k.to_double(), p))
  }
  grid.push(svg_path("M8 148H288M148 8V288", attrs().set("stroke", "#475f7b")))
  for t in [-1.0, -0.5, 0.5, 1.0] {
    grid.push(
      wrap("g", [
        axis_text(decimal(t), 148.0 + t * 100.0, 166, "middle"),
        axis_text(decimal(t), 142, 152.0 - t * 100.0, "end"),
      ]),
    )
  }
  grid.push(axis_text("Re", 276, 141, ""))
  grid.push(axis_text("Im", 157, 14, ""))
  // Last paint wins when a conjugate pair lands on the real axis.
  for j in 0..<=(2 * n) {
    if j == editor.selected {
      continue
    }
    let i = if j == 2 * n { editor.selected } else { j }
    let pt = editor.at(i)
    let selected = editor.selected == i
    let p = cls("root-handle")
      .set("key", i)
      .set("transform", translate(148.0 + pt.re * 100.0, 148.0 - pt.im * 100.0))
      .set("onPointerDown", fn(e : @r.Event) {
        e.prevent_default()
        plane.current.capture(e)
        drag.current = i
        (editor.choose)(i)
      })
    let handle = h(
      "circle",
      attrs()
      .set("r", 13)
      .set("fill", if selected { "#558fff3b" } else { "transparent" })
      .set("stroke", if selected { "#6e9eff" } else { "none" }),
      [],
    )
    let mark = if i < n {
      h(
        "circle",
        attrs()
        .set("r", 6)
        .set("fill", "#101e35")
        .set("stroke", "#47e6c6")
        .set("strokeWidth", 2.3),
        [],
      )
    } else {
      svg_path(
        "M-5 -5l10 10M-5 5l10 -10",
        attrs()
        .set("stroke", "#ffb55c")
        .set("strokeWidth", 2.5)
        .set("strokeLinecap", "round"),
      )
    }
    grid.push(h("g", p, [handle, mark]))
  }
  div("zplane", [
    wrap("div", [
      wrap("h3", [glyph("Orbit"), txt("Z 平面")]),
      plain("span", "拖动零极点"),
    ]),
    h("svg", style, FixedArray::from_array(grid[:])),
    div("root-key", [
      plain("span", "○　零点"),
      plain("span", "×　极点"),
    ]),
  ])
}

///|
fn root_coordinates(editor : RootEditor) -> @r.Node {
  let active = editor.selected
  let n = editor.design.zeros.length()
  let point = editor.at(active)
  let picker = FixedArray::makei(n * 2, fn(i) {
    let label = (if i < n { "Z" } else { "P" }) + (i % n + 1).to_string()
    h(
      "button",
      cls(if i == active { "active" } else { "" })
      .set("key", i)
      .set("onClick", fn() { (editor.choose)(i) }),
      [txt(label)],
    )
  })
  let re = setting(
    "实部",
    point.re,
    fn(x) { editor.update(active, x, point.im) },
    min=-1.26,
    max=1.26,
  )
  let im = if n > 1 && active % n < 2 {
    setting(
      "虚部",
      point.im,
      fn(y) { editor.update(active, point.re, y) },
      min=-1.26,
      max=1.26,
    )
  } else {
    @r.empty()
  }
  @r.fragment([
    input_group("编辑坐标", div("point-picker", picker)),
    div("root-input", [re, im]),
    plain_note(
      "前两个同类复根按共轭对联动。单个根限制在实轴上。",
    ),
  ])
}
