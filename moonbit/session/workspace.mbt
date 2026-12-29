///|
/// Small, in-memory tool settings survive navigation. The project format
/// lists the persistent keys explicitly. A template excludes input files,
/// captured results and design points associated with a particular project.
pub fn project_keys(template : Bool) -> FixedArray[String] {
  let keys : Array[String] = []
  if !template {
    for item in map_keys() {
      keys.push(item)
    }
  }
  for
    k in [
      "ns-design", "roots", "root-osr", "root-bits", "ntf-level", "search-max", "fir-plan",
      "tone-plan", "sar-lab",
    ] {
    keys.push(k)
  }
  if !template {
    for
      k in [
        "sar-training", "sar-validation", "sar-alignment", "sar-align-options", "pvt-data",
      ] {
      keys.push(k)
    }
  }
  keys.push("pvt-limits")
  if !template {
    keys.push("pvt-traces")
  }
  for
    k in [
      "pvt-mode", "pvt-params", "pvt-auto", "paper-style", "paper-colors", "paper-dpi",
      "scope-dark", "scope-base", "scope-marks",
    ] {
    keys.push(k)
  }
  FixedArray::from_array(keys[:])
}

///|
pub fn map_keys() -> FixedArray[String] {
  [
    "map-benchmark", "map-x", "map-y", "map-types", "map-all-types", "map-ranges",
    "map-query", "map-venue", "map-year", "map-sort",
  ]
}

///|
/// A slot distinguishes an existing tool whose current selection is empty
/// from a tool that has never been opened and still needs its initializer.
priv struct Slot[T] {
  value : T
}

///|
struct Workspace[T] {
  entries : Map[String, Slot[T]]
}

///|
pub fn[T] Workspace::new() -> Workspace[T] {
  { entries: Map([]), }
}

///|
pub fn[T] Workspace::read(
  self : Workspace[T],
  key : String,
  initial : () -> T,
) -> T {
  match self.entries.get(key) {
    None => initial()
    Some(slot) => slot.value
  }
}

///|
pub fn[T] Workspace::write(
  self : Workspace[T],
  key : String,
  value : T,
) -> Unit {
  self.entries[key] = { value, }
}

///|
pub fn[T] Workspace::prepare(
  self : Workspace[T],
  key : String,
  init : () -> T,
  change : (T) -> T,
) -> Unit {
  let next = change(self.read(key, init))
  self.write(key, next)
}

///|
/// Restoring a snapshot resets project keys, including absent ones. Keep
/// purely transient UI preferences, but reset pagination for a new filter.
pub fn[T] Workspace::load(
  self : Workspace[T],
  contains : (String) -> Bool,
  get : (String) -> T,
) -> Unit {
  self.entries.remove("map-page")
  for key in project_keys(false) {
    if contains(key) {
      self.write(key, get(key))
    } else {
      self.entries.remove(key)
    }
  }
}

///|
pub fn[T] Workspace::save(
  self : Workspace[T],
  template : Bool,
  write : (String, T) -> Unit,
) -> Unit {
  for key in project_keys(template) {
    if self.entries.get(key) is Some(slot) {
      write(key, slot.value)
    }
  }
}
