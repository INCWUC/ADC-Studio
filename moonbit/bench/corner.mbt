///|
/// Metadata inferred from the basename. Missing values stay unknown and
/// leading zeroes in Monte Carlo identifiers are kept for traceability.
pub(all) struct Corner {
  process : String
  vdd : Double?
  temp : Double?
  run : String?
}

///|
fn decimal_digit(code : Int32) -> Bool {
  code >= 48 && code <= 57
}

///|
fn boundary(s : String, i : Int32) -> Bool {
  if i < 0 || i >= s.length() {
    return true
  }
  let c = s[i].to_int()
  !decimal_digit(c) && !(c >= 65 && c <= 90)
}

///|
fn digits_end(s : String, start : Int32) -> Int32 {
  let mut i = start
  while i < s.length() && decimal_digit(s[i].to_int()) {
    i += 1
  }
  i
}

///|
fn engineering_value(s : String, first : Int32, end : Int32) -> Double? {
  let v = s[first:end].to_owned().replace_all(old="P", new=".")
  let d = @string.parse_double(v.trim_start(chars="+")) catch {
    _ => return None
  }
  if d.is_finite() {
    Some(d)
  } else {
    None
  }
}

///|
/// Match complete process and run tokens. Voltages can follow an existing
/// label (e.g. VDD1P8V). Allow both 1.8V and 1800mV, as well as -40°C.
pub fn corner(name : String) -> Corner {
  let s = if name.rev_find(".") is Some(dot) && dot + 1 < name.length() {
    name[:dot].to_upper().to_owned()
  } else {
    name.to_upper()
  }
  let mut process = ""
  let mut vdd = None
  let mut temp = None
  let mut run = None
  let n = s.length()
  for i in 0..<n {
    let input = s[i:]
    if boundary(s, i - 1) {
      if process == "" {
        for key in ["TT", "FF", "SS", "FS", "SF", "TYP", "SLOW", "FAST"] {
          if input.has_prefix(key[:]) && boundary(s, i + key.length()) {
            process = key
            break
          }
        }
      }
      if run is None {
        for key in ["MC", "MONTECARLO", "RUN", "SEED"] {
          if !input.has_prefix(key[:]) {
            continue
          }
          let mut j = i + key.length()
          if j < n && "_=-".contains_code_unit(s[j]) {
            j += 1
          }
          let k = digits_end(s, j)
          if k > j && boundary(s, k) {
            run = Some(s[j:k].to_owned())
            break
          }
        }
      }
    }
    if (vdd is Some(_) && temp is Some(_)) ||
      (i > 0 && decimal_digit(s[i - 1].to_int())) {
      continue
    }
    let signed = "+-".contains_code_unit(s[i])
    let start = if signed { i + 1 } else { i }
    let mut end = digits_end(s, start)
    if end == start {
      continue
    }
    if end < n && ".P".contains_code_unit(s[end]) {
      let last = digits_end(s, end + 1)
      if last > end + 1 {
        end = last
      }
    }
    if vdd is None && !signed {
      if s[end:].has_prefix("MV") &&
        boundary(s, end + 2) &&
        engineering_value(s, start, end) is Some(mv) {
        vdd = Some(mv / 1000.0)
      } else if s[end:].has_prefix("V") && boundary(s, end + 1) {
        vdd = engineering_value(s, start, end)
      }
    }
    if temp is None && (i == 0 || s[i - 1].to_int() != 46) {
      let next = if s[end:].has_prefix("°") { end + 1 } else { end }
      if s[next:].has_prefix("C") && boundary(s, next + 1) {
        temp = engineering_value(s, i, end)
      }
    }
  }
  { process, vdd, temp, run, }
}

///|
pub(all) struct ChannelRef {
  name : String
  axis : Int32
}

///|
pub(all) struct Remap {
  ids : FixedArray[Int32]
  clock : Int32
  time : Int32
}

///|
#derive(Debug)
pub suberror MappingError {
  Missing(String)
}

///|
/// Resolve by name before reusing a saved phase and conversion plan.
/// Duplicate names must never silently select the first signal.
pub fn remap(
  channels : FixedArray[ChannelRef],
  signals : FixedArray[String],
  edge : Bool,
  clock : String,
  time : Int32,
  axis : String,
) -> Remap raise MappingError {
  let index : Map[String, Int32] = Map([])
  for i in 0..<channels.length() {
    let name = channels[i].name
    index[name] = if index.contains(name) { -1 } else { i }
  }
  fn resolve(name : String) -> Int32 raise MappingError {
    let i = index.get_or_default(name, -1)
    if i < 0 {
      raise Missing(
        "找不到唯一的信号列 " + name + "，请核对表头。",
      )
    }
    i
  }
  let ids = FixedArray::make(signals.length(), -1)
  for i in 0..<signals.length() {
    ids[i] = resolve(signals[i])
  }
  let clock = if edge { resolve(clock) } else { -1 }
  let time = if time >= 0 { resolve(axis) } else { time }
  if time == -2 && ids.iter().any(fn(i) { channels[i].axis < 0 }) {
    raise Missing("缺少原始时间轴。")
  }
  { ids, clock, time, }
}
