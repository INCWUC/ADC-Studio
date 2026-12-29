///|
const DARK_MEDIA = "(prefers-color-scheme: dark)"

///|
pub(all) struct Appearance {
  mode : String
  dark : Bool
  choose : (String) -> Unit
}

///|
fn saved_appearance() -> String {
  match @r.pref("adc-appearance") {
    Some("system") => "system"
    Some("dark") => "dark"
    _ => "light"
  }
}

///|
/// Storage is best-effort. A blocked write cannot prevent the active
/// document or the mobile browser's theme colour from updating.
#export_name("useAppearance")
pub fn use_appearance() -> Appearance {
  let (mode, select) = @r.use_initial(saved_appearance)
  let (night, set_night) = @r.use_initial(fn() { @r.matches(DARK_MEDIA) })
  let dark = if mode == "system" { night } else { mode == "dark" }
  @r.mount(fn() { @r.watch_media(DARK_MEDIA, set_night) })
  @r.sync(dark, fn() {
    if dark {
      @r.apply_theme("dark", "#0e1524")
    } else {
      @r.apply_theme("light", "#ffffff")
    }
  })
  fn choose(value : String) -> Unit {
    select(value)
    @r.store_pref("adc-appearance", value)
  }
  { mode, dark, choose, }
}

///|
pub(all) struct Preference {
  value : Bool
  set : (Bool) -> Unit
}

///|
#export_name("usePreference")
pub fn use_preference(name : String, initial : Bool) -> Preference {
  let key = "adc-" + name
  let (value, update) = @r.use_initial(fn() {
    match @r.pref(key) {
      Some(s) => s == "true"
      None => initial
    }
  })
  fn set(next : Bool) -> Unit {
    update(next)
    @r.store_pref(key, if next { "true" } else { "false" })
  }
  { value, set, }
}

///|
#export_name("appearanceButton")
pub fn appearance_button(p : Appearance) -> @r.Node {
  let title = if p.dark {
    "切换至浅色外观"
  } else {
    "切换至深色外观"
  }
  let mark = if p.dark { "Sun" } else { "Moon" }
  icon_button(
    title,
    glyph(mark),
    fn() { (p.choose)(if p.dark { "light" } else { "dark" }) },
    "switch-mode",
    false,
  )
}

///|
#export_name("appearancePicker")
pub fn appearance_picker(p : Appearance) -> @r.Node {
  let choices = [
    ("light", "浅色", "Sun"),
    ("dark", "深色", "Moon"),
    ("system", "跟随系统", "Monitor"),
  ]
  let wave = "M0 28 L7 26 10 28 14 25 17 27 18 5 19 26 25 28 27 26 29 28 33 25 34 18 35 25 39 27 43 26 47 24 51 26 52 21 53 26 59 25 63 27 68 24 71 26 74 24 79 27 82 25 85 26 89 24 93 27 96 25 99 26 103 23 106 25"
  let items = FixedArray::makei(choices.length(), fn(i) {
    let (key, name, mark) = choices[i]
    let active = p.mode == key
    let click = attrs()
      .set("key", key)
      .set("aria-pressed", active)
      .set("onClick", fn() { (p.choose)(key) })
    let preview = h(
      "svg",
      attrs().set("viewBox", "0 0 106 32").set("preserveAspectRatio", "none"),
      [
        svg_path(
          wave,
          attrs()
          .set("stroke", "#53cdf4")
          .set("strokeWidth", "1.7")
          .set("fill", "none"),
        ),
      ],
    )
    let style = cls("look look-" + key).set("aria-hidden", "true")
    let badge = if active { wrap("b", [glyph("Check")]) } else { @r.empty() }
    h("button", click, [
      h("span", style, [
        wrap("i", []),
        wrap("i", []),
        wrap("i", []),
        preview,
        badge,
      ]),
      wrap("span", [glyph(mark), txt(name)]),
    ])
  })
  h("div", cls("looks").set("role", "group").set("aria-label", "外观"), items)
}
