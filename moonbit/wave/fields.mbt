///|
/// A row may contain quoted field separators and doubled quote characters.
/// Exported simulator rows never span lines. Allow quotes embedded inside
/// unquoted path names, as in v("path") X.
pub fn split_fields(
  line : String,
  sep : String,
) -> Result[Array[String], String] {
  let fields : Array[String] = []
  if sep != "" && !line.contains_char('"') {
    for part in line.split(sep[:]) {
      fields.push(part.trim().to_owned())
    }
    return Ok(fields)
  }
  let pending = StringBuilder()
  let mut quoted = false
  let mut escaped = false
  let mut has_value = false
  let mut i = 0
  for c in line {
    if escaped {
      escaped = false
      i = i + 1
      continue
    }
    if c == '"' {
      if quoted && i + 1 < line.length() && line[i + 1].to_int() == 34 {
        pending.write_char('"')
        escaped = true
        has_value = true
      } else if !quoted && has_value {
        pending.write_char('"')
      } else {
        quoted = !quoted
      }
    } else if !quoted &&
      (if sep == "" { c.is_whitespace() } else { sep.contains_char(c) }) {
      if sep != "" || has_value {
        fields.push(pending.to_string().trim().to_owned())
      }
      pending.reset()
      has_value = false
    } else {
      pending.write_char(c)
      if !c.is_whitespace() {
        has_value = true
      }
    }
    i = i + (if c.to_int() > 65535 { 2 } else { 1 })
  }
  if quoted {
    return Err(
      "引号未闭合。请按每行一个采样点的方式导出。",
    )
  }
  if sep != "" || has_value {
    fields.push(pending.to_string().trim().to_owned())
  }
  Ok(fields)
}

///|
fn separator(s : String) -> Result[String, String] {
  let mut found = ""
  let mut count = 1
  for sep in [",", ";", "\t"] {
    match split_fields(s, sep) {
      Ok(a) =>
        if a.length() > count {
          found = sep
          count = a.length()
        }
      Err(msg) => return Err(msg)
    }
  }
  Ok(found)
}

///|
fn factor(prefix : String) -> Double? {
  match prefix {
    "" => Some(1.0)
    "a" => Some(1.0e-18)
    "f" => Some(1.0e-15)
    "p" => Some(1.0e-12)
    "n" => Some(1.0e-9)
    "u" | "µ" | "μ" => Some(1.0e-6)
    "m" => Some(1.0e-3)
    "k" | "K" => Some(1.0e3)
    "meg" | "M" => Some(1.0e6)
    "G" => Some(1.0e9)
    "T" => Some(1.0e12)
    _ => None
  }
}

///|
fn suffix(name : String) -> String {
  let s = name.trim().trim_end(chars=")]")
  let mut i = s.length()
  while i > 0 {
    let c = s[i - 1].to_int()
    if c <= 32 || c == 95 || c == 40 || c == 91 || c == 47 {
      break
    }
    i = i - 1
  }
  s[i:].to_owned()
}

///|
/// Seconds per numeric unit, inferred only at a header or unit boundary.
pub fn time_unit(name : String) -> Double? {
  match suffix(name).to_lower() {
    "s" | "sec" | "secs" | "seconds" => Some(1.0)
    "ms" => Some(1.0e-3)
    "us" | "µs" | "μs" => Some(1.0e-6)
    "ns" => Some(1.0e-9)
    "ps" => Some(1.0e-12)
    "fs" => Some(1.0e-15)
    _ => None
  }
}

///|
fn volts(name : String) -> Double? {
  let s = suffix(name)
  if s.has_suffix("v") || s.has_suffix("V") {
    let p = s[:s.length() - 1].to_owned()
    match p {
      "" | "f" | "p" | "n" | "m" | "u" | "µ" | "μ" | "k" | "M" => factor(p)
      _ => None
    }
  } else {
    None
  }
}

///|
fn digit(code : Int32) -> Int32 {
  if code >= 48 && code <= 57 {
    code - 48
  } else if code >= 65 && code <= 70 {
    code - 55
  } else if code >= 97 && code <= 102 {
    code - 87
  } else {
    -1
  }
}

///|
fn radix_number(s : String, base : Int32) -> Double {
  if s == "" {
    return @double.not_a_number
  }
  let mut v = 0.0
  for i in 0..<s.length() {
    let k = digit(s[i].to_int())
    if k < 0 || k >= base {
      return @double.not_a_number
    }
    v = v * base.to_double() + k.to_double()
  }
  v
}

///|
priv struct Word {
  base : Int32
  width : Int32
  value : Double
}

///|
fn digital(s : String) -> Word? {
  let n = s.length()
  if n < 3 {
    return None
  }
  let mut pos = 0
  let mut width = 0
  if s.has_prefix("0x") ||
    s.has_prefix("0X") ||
    s.has_prefix("0b") ||
    s.has_prefix("0B") {
    pos = 1
  } else {
    while pos < n && s[pos].to_int() >= 48 && s[pos].to_int() <= 57 {
      pos = pos + 1
    }
    if pos + 2 >= n || s[pos].to_int() != 39 {
      return None
    }
    if pos > 0 {
      width = @string.parse_int(s[:pos], radix=10) catch { _ => 1000000 }
    }
    pos = pos + 1
  }
  let base = match s[pos].to_int() {
    98 | 66 => 2
    104 | 72 | 88 | 120 => 16
    68 | 100 => 10
    _ => return None
  }
  let v = s[pos + 1:].to_owned().replace_all(old="_", new="")
  for i in 0..<v.length() {
    let k = v[i].to_int()
    if digit(k) < 0 && k != 88 && k != 120 && k != 90 && k != 122 {
      return None
    }
  }
  if width == 0 {
    width = if base == 2 {
      v.length()
    } else if base == 16 {
      4 * v.length()
    } else {
      0
    }
  }
  Some({ base, width, value: radix_number(v, base), })
}

///|
fn blank(s : String) -> Bool {
  if s == "" {
    return true
  }
  let mut special = true
  for c in s {
    if !"xXzZ?_-".contains_char(c) {
      special = false
      break
    }
  }
  if special {
    return true
  }
  match s.to_lower() {
    "n/a" | "na" | "nan" | "undefined" | "nil" | "inf" | "-inf" | "unknown" =>
      true
    _ => false
  }
}

///|
/// Use the same IEEE-754 decimal reader as the JS host. Prefixes, exponent
/// normalization, unknown logic and dimensions are resolved in MoonBit.
#cfg(target="js")
pub extern "js" fn decimal(text : String) -> Double =
  #| (text) => Number(text)

///|
#cfg(not(target="js"))
pub fn decimal(text : String) -> Double {
  if text.contains_char('_') {
    return @double.not_a_number
  }
  @string.parse_double(text[:]) catch {
    _ => @double.not_a_number
  }
}

///|
/// Parse a simulator number, converting explicit engineering units into
/// header units. An unknown digital state remains NaN until sampling.
pub fn read_value(raw : String, unit : Double) -> Double {
  if raw == "" {
    return @double.not_a_number
  }
  let direct = decimal(raw)
  if direct.is_finite() {
    return direct
  }
  if blank(raw) {
    return @double.not_a_number
  }
  match raw.to_lower() {
    "high" | "h" | "true" => return 1.0
    "low" | "l" | "false" => return 0.0
    _ => ()
  }
  if digital(raw) is Some(v) {
    return v.value
  }
  let mut pos = 0
  while pos < raw.length() {
    let c = raw[pos].to_int()
    if (c < 48 || c > 57) &&
      c != 43 &&
      c != 45 &&
      c != 46 &&
      c != 68 &&
      c != 100 &&
      c != 69 &&
      c != 101 {
      break
    }
    pos = pos + 1
  }
  if pos == 0 {
    return @double.not_a_number
  }
  let number = raw[:pos]
    .to_owned()
    .replace_all(old="D", new="e")
    .replace_all(old="d", new="e")
  let mut tail = raw[pos:].trim().to_owned()
  let absolute = tail != ""
  for suffix in ["sec", "Hz", "V", "v", "S", "s", "A"] {
    if tail.strip_suffix(suffix[:]) is Some(s) {
      tail = s.trim().to_owned()
      break
    }
  }
  guard factor(tail) is Some(scale) else { return @double.not_a_number }
  decimal(number) * scale / (if absolute { unit } else { 1.0 })
}

///|
fn data_token(s : String) -> Bool {
  if read_value(s, 1.0).is_finite() || blank(s) || digital(s) is Some(_) {
    return true
  }
  for c in s {
    if !"01xXzZ_".contains_char(c) {
      return false
    }
  }
  true
}
