///|
fn round_unit(n : Double) -> Double {
  @format.significant(n, 15)
}

///|
#export_name("rangeFilter")
pub fn range_filter(
  d : String,
  value : @bench.Bounds,
  custom : Bool,
  change : (@bench.Bounds, Bool) -> Unit,
) -> @r.Node {
  let speed = d == "fs"
  let label = if speed { "采样速度" } else { "信号带宽" }
  let unit_names = if speed {
    ["S/s", "kS/s", "MS/s", "GS/s"]
  } else {
    ["Hz", "kHz", "MHz", "GHz"]
  }
  let presets = @bench.presets(d)
  let bounds = @bench.interval(value, round_unit)
  let mut selected = -1
  if !custom {
    for i in 0..<presets.length() {
      let candidate = @bench.interval(presets[i], round_unit)
      if candidate.active == bounds.active &&
        candidate.low == bounds.low &&
        candidate.high == bounds.high {
        selected = i
        break
      }
    }
  }
  let options : FixedArray[OptionItem] = FixedArray::makei(
    presets.length() + 1,
    fn(i) {
      if i == presets.length() {
        return { value: "-1", label: "自定义", }
      }
      if i == 0 {
        return { value: "0", label: "不限", }
      }
      let p = presets[i]
      let range = if p.min == "" {
        "≤ " + p.max
      } else if p.max == "" {
        "≥ " + p.min
      } else {
        p.min + "–" + p.max
      }
      { value: i.to_string(), label: range + " " + unit_names[p.unit], }
    },
  )
  let pick = optional_select(label + "范围", selected, options, fn(i) {
    if i < 0 {
      change(value, true)
    } else {
      change(presets[i], false)
    }
  })
  let error = bounds.error != ""
  fn field(low : Bool) -> @r.Node {
    let name = if low { "下限" } else { "上限" }
    let text = if low { value.min } else { value.max }
    let props = attrs()
      .set("inputMode", "decimal")
      .set("placeholder", name)
      .set("aria-label", label + name)
      .set("value", text)
      .set("aria-invalid", error)
      .set("onChange", fn(e : @r.Event) {
        let next = if low {
          { ..value, min: e.value(), }
        } else {
          { ..value, max: e.value(), }
        }
        change(next, true)
      })
    if error {
      ignore(props.set("aria-describedby", "error-" + d))
    }
    h("input", props, [])
  }
  let choices : FixedArray[OptionItem] = FixedArray::makei(4, fn(i) {
    { value: i.to_string(), label: unit_names[i], }
  })
  let unit = optional_select(label + "单位", value.unit, choices, fn(unit) {
    change(@bench.convert_unit(value, unit, round_unit, decimal), custom)
  })
  let style = "range-bounds" +
    (if error { " invalid" } else if bounds.active { " active" } else { "" })
  let warning = if error {
    h("span", attrs().set("role", "alert").set("id", "error-" + d), [
      txt(label + bounds.error),
    ])
  } else {
    @r.empty()
  }
  let props = cls("survey-range")
    .set("role", "group")
    .set("aria-label", label)
    .set("data-custom", selected < 0)
  h("div", props, [
    plain("b", label),
    pick,
    div(style, [field(true), plain("span", "–"), field(false), unit]),
    warning,
  ])
}

///|
pub(all) struct Family {
  name : String
  description : String
  ink : String
}

///|
#export_name("familyFilters")
pub fn family_filters(
  families : FixedArray[Family],
  active : FixedArray[String],
  select : (FixedArray[String]) -> Unit,
  all : Bool,
  set_mode : (Bool) -> Unit,
) -> @r.Node {
  let (more, expand) = @r.use_state(false)
  let common = [
    "SS", "SAR", "NS-SAR", "Pipeline", "ΣΔ", "Flash", "VCO", "TI", "其他",
  ]
  let items : Map[String, Family] = Map([])
  for family in families {
    items[family.name] = family
  }
  fn button(f : Family) -> @r.Node {
    let tag = f.name
    let on = active.iter().any(fn(k) { k == tag })
    if !more && !on && !common.contains(tag) {
      return @r.empty()
    }
    fn toggle_family() -> Unit {
      let list = active.iter().filter(fn(name) { name != tag }).to_array()
      if !on {
        list.push(tag)
      }
      select(FixedArray::from_array(list[:]))
    }
    let props = attrs()
      .set("key", tag)
      .set("title", f.description)
      .set("aria-pressed", on)
      .set("style", attrs().set("--family", f.ink))
      .set("onClick", toggle_family)
    if !more && !on && tag is ("Flash" | "TI" | "VCO" | "其他") {
      ignore(props.set("className", "map-secondary"))
    }
    h("button", props, [
      if on {
        icon("Check")
      } else {
        wrap("i", [])
      },
      txt(tag),
    ])
  }
  let buttons : Array[@r.Node] = []
  for name in common {
    if items.get(name) is Some(f) {
      buttons.push(button(f))
    }
  }
  for f in families {
    if !common.contains(f.name) {
      buttons.push(button(f))
    }
  }
  let reset = attrs()
    .set("aria-pressed", active.length() == 0)
    .set("onClick", fn() { select([]) })
  let toggle = cls("map-more")
    .set("aria-expanded", more)
    .set("onClick", fn() { expand(!more) })
  let policy = if active.length() > 1 {
    selector(
      "类型匹配方式",
      [("any", "任一类型"), ("all", "同时满足")],
      if all {
        "all"
      } else {
        "any"
      },
      fn(v) { set_mode(v == "all") },
    )
  } else {
    plain("span", "可多选")
  }
  let props = cls("map-keys")
    .set("role", "group")
    .set("aria-label", "按架构筛选")
  h("div", props, [
    plain("b", "ADC 类型"),
    h("button", reset, [txt("全部")]),
    @r.fragment(FixedArray::from_array(buttons[:])),
    h("button", toggle, [
      txt(if more { "收起" } else { "更多" }),
      icon("ChevronDown"),
    ]),
    policy,
  ])
}
