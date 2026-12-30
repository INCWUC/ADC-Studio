///|
/// Reader policy shared by full, compact and template manifests. Do not
/// infer a template from a missing active record.
pub(all) struct ProjectLayout {
  records : Int32
  users : Int32
  active : Int32
  template : Bool
  compact : Bool
  has_blocks : Bool
  has_external : Bool
  has_lab : Bool
  has_map : Bool
}

///|
pub fn ProjectLayout::valid(p : ProjectLayout) -> Bool {
  if p.records < 0 ||
    p.users < 0 ||
    p.users > RECORD_LIMIT ||
    p.users > p.records ||
    p.records > RECORD_LIMIT + 3 {
    return false
  }
  if p.template {
    return !p.compact &&
      p.records == 0 &&
      !p.has_blocks &&
      !p.has_external &&
      !p.has_lab &&
      !p.has_map
  }
  if p.active < 0 || p.active >= p.records {
    return false
  }
  if p.compact {
    return p.records == 1 && !p.has_external && !p.has_lab && !p.has_map
  }
  true
}

///|
pub fn valid_region(lo : Double, hi : Double, length : Int32) -> Bool {
  lo.is_finite() &&
  hi.is_finite() &&
  lo.floor() == lo &&
  hi.floor() == hi &&
  lo >= 0.0 &&
  hi > lo &&
  hi <= length.to_double()
}
