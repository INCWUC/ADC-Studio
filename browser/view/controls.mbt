///|
#export_name("iconButton")
pub fn icon_button(
  label : String,
  child : @r.Node,
  action : () -> Unit,
  extra : String,
  disabled : Bool,
) -> @r.Node {
  let p = cls("icon-btn " + extra)
    .set("type", "button")
    .set("disabled", disabled)
    .set("aria-label", label)
    .set("title", label)
    .set("onClick", action)
  h("button", p, [child])
}

///|
pub(all) struct OptionItem {
  value : String
  label : String
}

///|
#export_name("choice")
pub fn choice(
  items : FixedArray[OptionItem],
  value : String,
  label : String,
  change : (String) -> Unit,
  disabled : Bool,
) -> @r.Node {
  let options = FixedArray::makei(items.length(), fn(i) {
    let item = items[i]
    h("option", attrs().set("key", item.value).set("value", item.value), [
      txt(item.label),
    ])
  })
  let p = attrs()
    .set("aria-label", label)
    .set("value", value)
    .set("disabled", disabled)
    .set("onChange", fn(e : @r.Event) { change(e.value()) })
  h("div", cls("select"), [h("select", p, options), glyph("ChevronDown")])
}

///|
#export_name("formField")
pub fn form_field(label : String, tip : @r.Node, child : @r.Node) -> @r.Node {
  h("div", cls("field"), [
    h("div", cls("field-label"), [txt(label), tip]),
    child,
  ])
}

///|
pub(all) struct Edit {
  label : String
  value : Double
  unit : String
  min : Double
  max : Double
  step : String
  immediate : Bool
  change : (Double) -> Unit
  normalize : ((Double) -> Double)?
}

///|
extern "js" fn numeric_value(s : String) -> Double =
  #| s => Number(s)

///|
/// Keep partially typed values such as 1e- separate from the applied
/// number. While focused a field owns its draft. A blur commits a valid,
/// clamped value or restores the previous one.
#export_name("numericField")
pub fn numeric_field(o : Edit) -> @r.Node {
  let (input, set) = @r.use_state(@format.decimal(o.value))
  let focused = @r.use_ref(false)
  let integer = o.step == "1"
  @r.sync(o.value, fn() {
    if !focused.current {
      set(@format.decimal(o.value))
    }
  })
  fn commit() -> Unit {
    focused.current = false
    let v = numeric_value(input)
    let next = if input == "" || !v.is_finite() {
      o.value
    } else {
      Double::min(o.max, Double::max(o.min, v))
    }
    let n = match o.normalize {
      Some(adjust) => adjust(next)
      None => if integer { (next + 0.5).floor() } else { next }
    }
    set(@format.decimal(n))
    if n != o.value {
      (o.change)(n)
    }
  }
  fn edit(e : @r.Event) -> Unit {
    let raw = e.value()
    set(raw)
    if raw == "" {
      return
    }
    let v = numeric_value(raw)
    if v.is_finite() &&
      (
        o.immediate ||
        (v >= o.min && v <= o.max && (!integer || v.floor() == v))
      ) {
      (o.change)(v)
    }
  }
  let p = attrs()
    .set("type", "number")
    .set("aria-label", o.label)
    .set("min", o.min)
    .set("max", o.max)
    .set("step", o.step)
    .set("value", input)
    .set("onFocus", fn() { focused.current = true })
    .set("onBlur", commit)
    .set("onChange", edit)
    .set("onKeyDown", fn(e : @r.Event) { if e.key() == "Enter" { e.blur() } })
  let unit = if o.unit == "" {
    @r.empty()
  } else {
    h("span", attrs(), [txt(o.unit)])
  }
  h("label", cls("numberbox"), [h("input", p, []), unit])
}

///|
#export_name("toggle")
pub fn toggle(
  name : String,
  checked : Bool,
  change : (Bool) -> Unit,
) -> @r.Node {
  let p = cls("switchrow")
    .set("type", "button")
    .set("role", "switch")
    .set("aria-checked", checked)
    .set("onClick", fn() { change(!checked) })
  h("button", p, [h("span", attrs(), [txt(name)]), h("i", attrs(), [])])
}

///|
#export_name("rangeField")
pub fn range_field(
  label : String,
  min : Double,
  max : Double,
  step : Double,
  value : Double,
  unit : String,
  change : (Double) -> Unit,
) -> @r.Node {
  let pct = if max == min { 0.0 } else { (value - min) / (max - min) * 100.0 }
  let style = attrs().set("--pct", @format.decimal(pct) + "%")
  let p = attrs()
    .set("aria-label", label)
    .set("type", "range")
    .set("min", min)
    .set("max", max)
    .set("step", step)
    .set("value", value)
    .set("style", style)
    .set("onChange", fn(e : @r.Event) { change(numeric_value(e.value())) })
  h("label", cls("range"), [
    h("span", attrs(), [
      txt(label),
      h("b", attrs(), [txt(@format.decimal(value) + " " + unit)]),
    ]),
    h("input", p, []),
  ])
}

///|
pub(all) struct SegmentItem {
  key : String
  label : @r.Node
  selected : Bool
}

///|
#export_name("segmented")
pub fn segmented(
  items : FixedArray[SegmentItem],
  change : (Int32) -> Unit,
  small : Bool,
) -> @r.Node {
  let buttons = FixedArray::makei(items.length(), fn(i) {
    let item = items[i]
    let p = cls(if item.selected { "selected" } else { "" })
      .set("type", "button")
      .set("key", item.key)
      .set("aria-pressed", item.selected)
      .set("onClick", fn() { change(i) })
    let selected = if item.selected {
      @r.component("Check", cls("sr-only"), [])
    } else {
      @r.empty()
    }
    h("button", p, [item.label, selected])
  })
  h("div", cls(if small { "seg small" } else { "seg" }), buttons)
}

///|
#export_name("panel")
pub fn panel(
  title : String,
  mark : @r.Node,
  action : @r.Node,
  reset : (() -> Unit)?,
  child : @r.Node,
  extra : String,
) -> @r.Node {
  let right = match reset {
    Some(clear) =>
      icon_button("恢复默认设置", glyph("RotateCcw"), clear, "", false)
    None => action
  }
  h("section", cls("card panel " + extra), [
    h("header", attrs(), [h("h3", attrs(), [mark, txt(title)]), right]),
    child,
  ])
}

///|
pub(all) struct Reading {
  label : String
  value : String
  unit : String
}

///|
#export_name("stats")
pub fn stats(items : FixedArray[Reading]) -> @r.Node {
  let readings = FixedArray::makei(items.length(), fn(i) {
    let row = items[i]
    let unit = if row.unit == "" {
      @r.empty()
    } else {
      h("small", attrs(), [txt(row.unit)])
    }
    h("div", attrs().set("key", row.label), [
      h("span", attrs(), [txt(row.label)]),
      h("strong", attrs(), [txt(row.value + " "), unit]),
    ])
  })
  h("div", cls("stats"), readings)
}
