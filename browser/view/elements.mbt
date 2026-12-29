///|
/// Shared HTML primitives for the MoonBit views. JS bindings are isolated
/// in the react package. Building properties never mutates incoming props.
fn attrs() -> @r.Props {
  @r.props()
}

///|
fn cls(name : String) -> @r.Props {
  attrs().set("className", name)
}

///|
fn txt(s : String) -> @r.Node {
  @r.text(s)
}

///|
fn h(tag : String, p : @r.Props, children : FixedArray[@r.Node]) -> @r.Node {
  @r.element(tag, p, children)
}

///|
fn icon(name : String) -> @r.Node {
  @r.component(name, attrs().set("aria-hidden", "true"), [])
}

///|
fn glyph(name : String) -> @r.Node {
  @r.component(name, attrs(), [])
}
