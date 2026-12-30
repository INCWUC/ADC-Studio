///|
fn valid_design_record(d : Field) -> Bool {
  if !d.get("source").any_of(["manual", "fft", "demo", "pvt", "pvtDemo"]) ||
    !d.get("review").optional("boolean") {
    return false
  }
  let fs = d.get("fs").number()
  let fin = d.get("fin")
  if fin.kind() != "null" &&
    !(fin.number().is_finite() &&
    fin.number() >= 0.0 &&
    fin.number() <= fs / 2.0 * (1.0 + 1.0e-12)) {
    return false
  }
  let power = d.get("power")
  let amount = if power.kind() == "null" { None } else { Some(power.number()) }
  @bench.design_issue(
    d.get("name").string(),
    fs,
    d.get("bw").number(),
    d.get("sndr").number(),
    amount,
  ) ==
  ""
}

///|
/// The selected reference is stored outside the list of other designs.
/// Its insertion position is allowed to be exactly others.length().
#export_name("validMap")
pub fn valid_map(
  tools : Field,
  families : FixedArray[String],
  factors : FixedArray[Double],
) -> Bool {
  let b = tools.get("map-benchmark")
  let design = b.get("design")
  let selected = design.kind() == "object"
  if !b.missing() {
    if !factors.iter().any(fn(n) { n == b.get("factor").number() }) ||
      !b.get("view").any_of(["all", "near", "zoom"]) {
      return false
    }
    if selected {
      if !valid_design_record(design) {
        return false
      }
    } else if design.kind() != "null" || b.get("view").string() != "all" {
      return false
    }
    let group = b.get("group")
    if !group.missing() {
      guard group.get("others").array() is Some(items) else { return false }
      let index = group.get("index")
      if !selected ||
        items.length() < 1 ||
        items.length() >= 6 ||
        !index.integer() ||
        index.number() < 0.0 ||
        index.number() > items.length().to_double() ||
        !items.iter().all(valid_design_record) {
        return false
      }
    }
  }
  let types = tools.get("map-types")
  if !types.missing() {
    guard types.array() is Some(tags) else { return false }
    if tags.length() > families.length() {
      return false
    }
    let found : Array[String] = []
    for t in tags {
      if !t.any_of(families) || found.contains(t.string()) {
        return false
      }
      found.push(t.string())
    }
  }
  // Preserve a draft min/max string, even if the user has not finished
  // entering it. The range editor is responsible for the inline warning.
  let ranges = tools.get("map-ranges")
  if !ranges.missing() {
    for name in ["bw", "fs"] {
      let r = ranges.get(name)
      if r.get("min").kind() != "string" ||
        r.get("max").kind() != "string" ||
        !r.get("unit").integer() ||
        !r.within("unit", 0, 3) ||
        !r.get("custom").optional("boolean") {
        return false
      }
    }
  }
  tools.choice("map-x", ["fs", "bw"]) &&
  tools.choice("map-y", ["sndr", "power", "walden", "schreier"]) &&
  tools.choice("map-venue", ["all", "ISSCC", "VLSI"]) &&
  tools.get("map-all-types").optional("boolean") &&
  (
    tools.choice("map-sort", ["year", "sndr", "power", "bw", "fs", "schreier"]) ||
    (selected && tools.get("map-sort").string() == "nearest")
  ) &&
  tools.within("map-year", 1997, 2026, integer=true) &&
  tools.get("map-query").optional("string")
}
