///|
pub fn data_tool(id : String) -> Bool {
  id is ("fft" | "wave" | "linearity" | "hist" | "decimate" | "tones")
}

///|
pub fn affected_by_draft(id : String) -> Bool {
  id is ("export" | "decimate" | "tones" | "paper" | "pvt" | "wave" | "delay")
}

///|
pub fn drop_target(first : String, count : Int32, page : String) -> String {
  if count <= 0 {
    return ""
  }
  if first.to_lower().has_suffix(".adcproj") {
    "project"
  } else if count > 1 || page == "pvt" {
    "pvt"
  } else {
    "import"
  }
}

///|
pub fn shortcut(key : String, modified : Bool, target : String) -> String {
  if modified {
    match key.to_lower() {
      "k" => "search"
      "s" => "project"
      "o" => "import"
      _ => ""
    }
  } else if key == "?" && !(target is ("INPUT" | "SELECT" | "TEXTAREA")) {
    "help"
  } else {
    ""
  }
}

///|
pub fn fold_group(
  folded : FixedArray[String],
  name : String,
  open : Bool,
) -> FixedArray[String] {
  let items = folded.iter().filter(fn(v) { v != name }).to_array()
  if !open && items.length() == folded.length() {
    items.push(name)
  }
  FixedArray::from_array(items[:])
}
