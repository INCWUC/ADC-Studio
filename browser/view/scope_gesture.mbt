///|
priv struct ScopeDrag {
  mode : String
  t : Double
  origin : Double
  which : Int32
  shift : Double
  initial : @wave.Interval
}

///|
priv struct ScopeTools {
  f : TimeFrame
  ab : @wave.Interval
  mode : String
  active : Int32
  select : (@wave.Interval) -> Unit
  zoom : (Double, Double) -> Unit
  reset : () -> Unit
  pick : (Int32) -> Unit
}

///|
fn scope_surface(
  node : @r.Ref[@r.Element],
  o : ScopeTools,
  lines : @r.Node,
  output : @wave.Lane,
  marks : Bool,
  domain : @wave.Interval,
) -> @r.Node {
  let no_drag : ScopeDrag? = None
  let drag = @r.use_ref(no_drag)
  let no_band : @wave.Interval? = None
  let (band, preview) = @r.use_state(no_band)
  let f = o.f
  let span = f.window.span()
  let ab = o.ab
  let zoom = o.zoom
  @r.effect_on(
    [@r.dep(f.window), @r.dep(f.width), @r.dep(domain.a), @r.dep(domain.b)],
    fn() {
      node.current.wheel(fn(e, delta) {
        if delta == 0.0 {
          return
        }
        e.prevent_default()
        let t = f.at(e.client_x() - e.box().left)
        let factor = if delta > 0.0 { 1.4 } else { 1.0 / 1.4 }
        zoom(t + (f.window.a - t) * factor, span * factor)
      })
    },
  )
  fn follow(e : @r.Event) -> Unit {
    guard drag.current is Some(d) else { return }
    let t = f.at(e.client_x() - d.shift - e.box().left)
    match d.mode {
      "pan" => zoom(d.origin - (e.client_x() - d.t) * span / f.w, span)
      "box" => preview(Some({ a: d.t, b: t, }))
      _ =>
        (o.select)(
          if d.which == 0 {
            { a: t, b: d.initial.b, }
          } else {
            { a: d.initial.a, b: t, }
          },
        )
    }
  }
  fn begin(e : @r.Event) -> Unit {
    let x = e.client_x() - e.box().left
    let tag = e.target_attr("data-cursor")
    if x < f.left - 4.0 && tag == "" {
      return
    }
    e.capture_pointer()
    let kind = if e.button() == 1 || e.shift() { "pan" } else { o.mode }
    let handle = if kind == "cursor" && tag != "" {
      numeric_value(tag).to_int()
    } else {
      -1
    }
    let values = [ab.a, ab.b]
    fn distance(i : Int32) -> Double {
      let v = values[i]
      if f.visible(v) {
        (f.x(v) - x).abs()
      } else {
        @double.infinity
      }
    }
    let nearest = if distance(o.active) <= distance(1 - o.active) {
      o.active
    } else {
      1 - o.active
    }
    let which = if handle >= 0 {
      handle
    } else if distance(nearest) < 9.0 {
      nearest
    } else {
      o.active
    }
    let shift = if handle >= 0 { x - f.x(values[handle]) } else { 0.0 }
    let t = if kind == "pan" { e.client_x() } else { f.at(x) }
    drag.current = Some({
      which,
      initial: ab,
      shift,
      t,
      origin: f.window.a,
      mode: kind,
    })
    if handle < 0 {
      follow(e)
    }
  }
  fn end(e : @r.Event) -> Unit {
    guard drag.current is Some(d) else { return }
    let t = f.at(e.client_x() - e.box().left)
    if d.mode == "box" && (t - d.t).abs() > span * 4.0 / f.w {
      let region = @wave.Interval::{ a: d.t, b: t, }.ordered()
      (o.select)(region)
      zoom(region.a, region.span())
    } else if d.mode == "cursor" {
      (o.pick)(1 - d.which)
    }
    drag.current = None
    preview(None)
  }
  fn cancel() -> Unit {
    guard drag.current is Some(d) else { return }
    if d.mode == "cursor" {
      (o.select)(d.initial)
    }
    drag.current = None
    preview(None)
  }
  let style = attrs().set(
    "cursor",
    if o.mode == "pan" {
      "grab"
    } else {
      "crosshair"
    },
  )
  let p = cls("scope-svg")
    .set("ref", node)
    .set("style", style)
    .set("onPointerDown", begin)
    .set("onPointerMove", follow)
    .set("onPointerUp", end)
    .set("onPointerCancel", cancel)
    .set("onLostPointerCapture", cancel)
    .set("onDoubleClick", o.reset)
  let label = "0 0 " + decimal(f.width) + " " + decimal(f.height)
  let canvas = attrs()
    .set("width", "100%")
    .set("height", f.height)
    .set("viewBox", label)
  h("div", p, [
    h("svg", canvas, [
      time_grid(f, output, marks),
      lines,
      scope_pins(f, ab, band),
    ]),
  ])
}
