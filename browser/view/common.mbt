///|
fn[T] tool(key : String, initial : T) -> (T, (T) -> Unit) {
  @r.persisted(key, initial, tool_state)
}

///|
fn reading(label : String, value : String, unit~ : String = "") -> Reading {
  { label, value, unit, }
}

///|
fn div(name : String, items : FixedArray[@r.Node]) -> @r.Node {
  h("div", cls(name), items)
}

///|
fn wrap(tag : String, items : FixedArray[@r.Node]) -> @r.Node {
  h(tag, attrs(), items)
}

///|
fn plain(tag : String, text : String) -> @r.Node {
  wrap(tag, [txt(text)])
}

///|
fn panel_view(
  title : String,
  children : FixedArray[@r.Node],
  mark~ : String = "",
  action? : @r.Node,
  reset? : () -> Unit,
  extra~ : String = "",
) -> @r.Node {
  let symbol = if mark != "" {
    glyph(mark)
  } else if reset is Some(_) {
    glyph("SlidersHorizontal")
  } else {
    @r.empty()
  }
  panel(
    title,
    symbol,
    action.unwrap_or(@r.empty()),
    reset,
    @r.fragment(children),
    extra,
  )
}

///|
fn number_input(
  label : String,
  value : Double,
  change : (Double) -> Unit,
  unit~ : String = "",
  min~ : Double = -1.0e12,
  max~ : Double = 1.0e12,
  step~ : String = "any",
  immediate~ : Bool = false,
  normalize? : (Double) -> Double,
) -> @r.Node {
  let properties : Edit = {
    label,
    value,
    change,
    unit,
    min,
    max,
    step,
    immediate,
    normalize,
  }
  @r.render(numeric_field, properties)
}

///|
fn input_group(label : String, child : @r.Node) -> @r.Node {
  form_field(label, @r.empty(), child)
}

///|
fn setting(
  label : String,
  value : Double,
  change : (Double) -> Unit,
  unit~ : String = "",
  min~ : Double = -1.0e12,
  max~ : Double = 1.0e12,
  step~ : String = "any",
) -> @r.Node {
  input_group(
    label,
    number_input(label, value, change, unit~, min~, max~, step~),
  )
}

///|
fn toolbar_action(
  c : String,
  icon_name : String,
  label : String,
  on_click : () -> Unit,
) -> @r.Node {
  let mark = if icon_name == "" { @r.empty() } else { glyph(icon_name) }
  h("button", cls(c).set("onClick", on_click), [mark, txt(label)])
}

///|
fn csv_file(name : String, rows : FixedArray[FixedArray[@report.Cell]]) -> Unit {
  @r.save_text(
    name,
    @report.csv(rows, fn(cell) { cell }, @format.decimal),
    "text/csv;charset=utf-8",
  )
}

///|
fn csv_action(
  label : String,
  name : String,
  rows : () -> FixedArray[FixedArray[@report.Cell]],
) -> @r.Node {
  toolbar_action("plain", "Download", label, fn() { csv_file(name, rows()) })
}

///|
fn series_color(i : Int32) -> String {
  match i % 8 {
    0 => "var(--trace-blue)"
    1 => "var(--trace-teal)"
    2 => "var(--trace-violet)"
    3 => "var(--trace-orange)"
    4 => "var(--trace-rose)"
    5 => "#5c84af"
    6 => "#42aad0"
    _ => "#c58447"
  }
}

///|
fn weight_bars(widths : FixedArray[Double]) -> @r.Node {
  div(
    "weight-bars",
    FixedArray::makei(widths.length(), fn(i) {
      let style = attrs()
        .set("flex", widths[i])
        .set("background", series_color(i))
      h("span", attrs().set("key", i).set("style", style), [])
    }),
  )
}

///|
fn adjust(
  values : FixedArray[Double],
  index : Int32,
  x : Double,
) -> FixedArray[Double] {
  let next = values.copy()
  next[index] = x
  next
}

///|
fn table_row(children : FixedArray[@r.Node]) -> @r.Node {
  wrap("tr", children)
}

///|
fn cell_text(s : String) -> @r.Node {
  plain("td", s)
}

///|
fn table_body(
  columns : FixedArray[@r.Node],
  rows : FixedArray[@r.Node],
) -> @r.Node {
  wrap("table", [wrap("thead", [table_row(columns)]), wrap("tbody", rows)])
}
