///|
#derive(Debug)
pub suberror ParseError {
  Invalid(String)
}

///|
priv struct Spec {
  name : String
  kind : String
  unit : String
  clock : Int32
  scale : Double
  mult : Double
}

///|
priv struct Layout {
  specs : Array[Spec]
  sep : String
  first : Int32
  paired : Bool
  format : String
  implicit : Bool
}

///|
fn fields(line : String, sep : String) -> Array[String] raise ParseError {
  match split_fields(line, sep) {
    Ok(values) => values
    Err(e) => raise Invalid(e)
  }
}

///|
fn at(a : Array[String], i : Int32) -> String {
  if i >= 0 && i < a.length() {
    a[i]
  } else {
    ""
  }
}

///|
fn is_unit(s : String) -> Bool {
  let k = s.trim(chars="([])").to_lower().to_owned()
  match k {
    ""
    | "seconds"
    | "second"
    | "sec"
    | "secs"
    | "volt"
    | "volts"
    | "bit"
    | "logic"
    | "code"
    | "yunit"
    | "xunit"
    | "1"
    | "-" => true
    _ => {
      let n = k.length()
      if n == 0 || n > 2 {
        return false
      }
      let suffix = k[n - 1].to_int()
      (suffix == 118 || suffix == 97 || suffix == 115) &&
      (n == 1 || "mµμpunfk".contains_code_unit(k[0]))
    }
  }
}

///|
fn unit_row(row : Array[String]) -> Bool {
  let mut present = false
  for item in row {
    if item != "" {
      present = true
    }
    if !is_unit(item) {
      return false
    }
  }
  present
}

///|
pub fn is_time(label : String) -> Bool {
  let text = label.trim().to_lower().to_owned()
  for prefix in ["time", "t", "时间", "x"] {
    if text.strip_prefix(prefix[:]) is Some(t) {
      if t.length() == 0 {
        return true
      }
      let ch = t[0]
      if ch.to_int() <= 32 || "_([".contains_code_unit(ch) {
        return true
      }
      if prefix != "x" &&
        ("./:".contains_code_unit(ch) || time_unit(t.to_owned()) is Some(_)) {
        return true
      }
    }
  }
  false
}

///|
fn without_unit(name : String) -> (String, String) {
  let x = name.trim()
  if x.has_suffix("]") || x.has_suffix(")") {
    let mut pos = x.length() - 2
    while pos >= 0 {
      let c = x[pos].to_int()
      if c == 40 || c == 91 {
        return (x[:pos].trim().to_owned(), x[pos + 1:x.length() - 1].to_owned())
      }
      pos = pos - 1
    }
  }
  (x.to_owned(), "")
}

///|
priv struct Axis {
  name : String
  key : String
}

///|
fn axis(label : String) -> Axis {
  let (base, unit) = without_unit(label)
  let n = base.length()
  if n > 0 && (n == 1 || " _.:\t".contains_code_unit(base[n - 2])) {
    let key = base[n - 1:].to_lower().to_owned()
    if key == "x" || key == "y" {
      return {
        key,
        name: if n == 1 {
          ""
        } else {
          base[:n - 2].trim().to_owned()
        },
      }
    }
  }
  {
    key: "",
    name: if unit != "" && (is_unit(unit) || volts(unit) is Some(_)) {
      base
    } else {
      label.trim().to_owned()
    },
  }
}

///|
fn time_spec(label : String, unit : String) -> Spec {
  let scale = match time_unit(unit) {
    Some(x) => x
    None => time_unit(label).unwrap_or(1.0)
  }
  {
    name: if label == "" {
      "Time"
    } else {
      label
    },
    kind: "time",
    clock: -1,
    scale,
    mult: 1.0,
    unit: if unit == "" {
      "s"
    } else {
      unit
    },
  }
}

///|
fn signal(label : String, unit : String, clock : Int32, ty : String) -> Spec {
  let mult = match volts(unit) {
    Some(v) => Some(v)
    None => volts(label)
  }
  let kind = if ty.to_lower().contains("logicbus") {
    "bus"
  } else if ty.to_lower().contains("digital") || ty.to_lower().contains("logic") {
    "logic"
  } else {
    "real"
  }
  {
    name: label,
    clock,
    kind,
    mult: mult.unwrap_or(1.0),
    scale: 1.0,
    unit: if mult is Some(_) {
      "V"
    } else {
      unit
    },
  }
}

///|
fn metadata(s : String) -> Array[String] {
  let values = []
  for part in s.split(";") {
    let label = part.trim().trim_end(chars=",").trim()
    if label != "" {
      values.push(label.to_owned())
    }
  }
  values
}

///|
fn grouped_pairs(a : Array[String]) -> Array[String] raise ParseError {
  let cells = fields(at(a, 0), ",")
  let values = []
  for i = 0; i < cells.length(); i = i + 2 {
    values.push(cells[i] + "," + at(cells, i + 1))
  }
  values
}

///|
fn xy(s : String) -> Bool {
  let t = s.trim().to_lower()
  if t.strip_prefix("x") is Some(rest) {
    if rest.trim_start().strip_prefix(",") is Some(v) {
      return v.trim_start().has_prefix("y")
    }
  }
  false
}

///|
fn parse_vcsv(head : Array[String]) -> Array[Spec] raise ParseError {
  let groups = head.filter(fn(s) { s.has_prefix(";") })
  let mut pos = -1
  for i in 0..<groups.length() {
    if xy(groups[i][1:].to_owned()) {
      pos = i
      break
    }
  }
  if pos < 0 || pos + 3 >= groups.length() {
    raise Invalid(
      "未找到 ViVA VCSV 的 X/Y、数据类型和坐标单位行。普通 X/Y 列请选 ViVA CSV。",
    )
  }
  let mut names = if pos > 0 &&
    !groups[pos - 1][1:].trim_start().to_lower().has_prefix("version") {
    metadata(groups[pos - 1])
  } else {
    []
  }
  let mut axes = metadata(groups[pos])
  let mut types = metadata(groups[pos + 1])
  let mut labels = metadata(groups[pos + 2])
  let mut units = metadata(groups[pos + 3])
  if axes.length() == 1 && fields(axes[0], ",").length() > 2 {
    axes = grouped_pairs(axes)
    types = grouped_pairs(types)
    labels = grouped_pairs(labels)
    units = grouped_pairs(units)
  }
  if names.length() == 1 && axes.length() > 1 {
    names = fields(names[0], ",")
  }
  let specs = []
  for i in 0..<axes.length() {
    let pair = fields(axes[i].to_lower(), ",")
    if pair.length() != 2 ||
      at(pair, 0) != "x" ||
      at(pair, 1) != "y" ||
      at(types, i) == "" ||
      at(labels, i) == "" ||
      at(units, i) == "" {
      raise Invalid(
        "VCSV 各信号的描述列数不匹配，请只导出瞬态波形。",
      )
    }
    let unit = fields(units[i], ",")
    let label = fields(labels[i], ",")
    let ty = fields(types[i], ",")
    let kind = types[i].to_lower()
    let key = (at(label, 0) + " " + at(unit, 0)).to_lower()
    if kind.contains("complex") ||
      kind.contains("string") ||
      key.contains("freq") ||
      key.contains("hz") {
      raise Invalid(
        "仅支持时间域的实数、逻辑电平或总线。请从 tran 结果导出。",
      )
    }
    let s = if at(names, i) != "" {
      names[i]
    } else if at(label, 1) != "" {
      label[1]
    } else {
      "信号 " + (i + 1).to_string()
    }
    let name = s.trim(chars="\"").to_owned()
    specs.push(time_spec(name + " X", at(unit, 0)))
    specs.push(signal(name, at(unit, 1), i * 2, at(ty, 1)))
  }
  specs
}

///|
fn is_comment(s : String) -> Bool {
  if s.has_prefix("#") ||
    s.has_prefix("//") ||
    s.has_prefix("%") ||
    s.has_prefix("*") {
    return true
  }
  if s.has_prefix(";") {
    let rest = s[1:].trim_start()
    return rest.length() > 0 &&
      !"0123456789+.−-;,".contains_code_unit(rest[0])
  }
  false
}

///|
fn looks_numeric(row : Array[String]) -> Bool {
  let mut any = false
  for s in row {
    if s == "" {
      continue
    }
    if data_token(s) {
      any = true
      continue
    }
    if s.length() > 6 || !radix_number(s, 16).is_finite() {
      return false
    }
  }
  any
}

///|
fn frequency_axis(raw : String) -> Bool {
  let name = raw.to_lower()
  for key in ["freq", "frequency", "sweep", "温度", "频率"] {
    if name.strip_prefix(key[:]) is Some(t) {
      if t.length() == 0 || " _([\t".contains_code_unit(t[0]) {
        return true
      }
    }
  }
  false
}

///|
/// Inspect only the bounded preamble. Handle Spectre shared time, ViVA
/// paired traces, shared X and bare columns with no header separately.
fn inspect_header(
  pre : Array[String],
  requested : String,
) -> Layout raise ParseError {
  let head = []
  let mut vcsv = false
  let mut sep = ""
  let mut n = 0
  let mut first = -1
  let mut names : Array[String] = []
  let mut units : Array[String] = []
  let mut ends_empty = false
  for i in 0..<pre.length() {
    let t = pre[i].trim().to_owned()
    if t == "" {
      continue
    }
    if t.has_prefix(";") {
      let rest = t[1:].trim_start().to_lower()
      if xy(rest.to_owned()) || rest.has_prefix("version") {
        vcsv = true
      }
    }
    if requested == "auto" && t.to_upper() is ("HEADER" | "TRACE" | "SWEEP") {
      raise Invalid(
        "这是 Spectre 结果数据库。请先在 ViVA 中选中瞬态信号并导出 CSV 或 VCSV。",
      )
    }
    if !is_comment(t) {
      let delim = match separator(t) {
        Ok(d) => d
        Err(msg) => raise Invalid(msg)
      }
      let row = fields(t, delim)
      if looks_numeric(row) {
        first = i
        sep = delim
        n = row.length()
        ends_empty = at(row, n - 1) == ""
        break
      }
    }
    head.push(t)
  }
  if first < 0 {
    raise Invalid(
      "未找到数值行。请导出 CSV / VCSV 时域波形，每行一个时间点，保留信号名称。",
    )
  }
  if vcsv || requested == "vcsv" {
    if requested != "auto" && requested != "vcsv" {
      raise Invalid(
        "检测到带信号描述的 ViVA VCSV，请选「自动识别」或「ViVA VCSV」。",
      )
    }
    let specs = parse_vcsv(head)
    if n > specs.length() + 1 {
      raise Invalid(
        "VCSV 的数据列数超过信号描述，请检查文件。",
      )
    }
    return {
      specs,
      sep: if sep == "" {
        ","
      } else {
        sep
      },
      first,
      paired: true,
      format: "vcsv",
      implicit: false,
    }
  }
  if n > 257 {
    raise Invalid(
      "数据超过 256 列。请在 ViVA 里仅选中所需信号。",
    )
  }
  for i = head.length() - 1; i >= 0; i = i - 1 {
    let raw = head[i]
    let offset = if raw.has_prefix("//") {
      2
    } else if "#%*".contains_code_unit(raw[0]) {
      1
    } else {
      0
    }
    let candidate = fields(raw[offset:].trim_start().to_owned(), sep)
    if candidate.length() == n - 1 && ends_empty && candidate.length() >= 2 {
      n = n - 1
    }
    if candidate.length() == n + 1 && candidate[n] == "" {
      ignore(candidate.pop())
    }
    if candidate.length() != n {
      continue
    }
    if units.length() == 0 &&
      unit_row(candidate) &&
      !(n > 1 && is_time(candidate[0])) {
      units = candidate
      continue
    }
    if candidate.iter().all(fn(v) { data_token(v) }) {
      continue
    }
    names = candidate
    break
  }
  if n >= 3 && names.length() == n && names[n - 1] == "" && ends_empty {
    let mut trailing = true
    for i in first..<pre.length() {
      if pre[i].trim() == "" {
        continue
      }
      let line = fields(pre[i], sep)
      if at(line, line.length() - 1) != "" {
        trailing = false
        break
      }
    }
    if trailing {
      ignore(names.pop())
      n = n - 1
    }
  }
  let has_header = names.length() > 0
  if !has_header {
    names = Array::makei(n, fn(i) { "列 " + (i + 1).to_string() })
  }
  let mut is_xy = n % 2 == 0
  let mut time_index = -1
  let mut more_axes = false
  for i in 0..<n {
    let kind = axis(names[i]).key
    let time = is_time(names[i])
    if time && time_index < 0 {
      time_index = i
    }
    if i > 0 && (time || kind == "x") {
      more_axes = true
    }
    if is_xy && i % 2 == 0 {
      let other = axis(names[i + 1]).key
      is_xy = (kind == "x" && other == "y") ||
        (time && !is_time(names[i + 1]) && n >= 4)
    }
  }
  let first_axis = axis(names[0]).key
  let lone = n > 1 &&
    !is_xy &&
    !more_axes &&
    (first_axis == "x" || (is_time(names[0]) && requested == "viva"))
  let shared = lone && (requested == "auto" || requested == "viva")
  let paired = (requested == "viva" && !shared) ||
    (requested == "auto" && is_xy)
  let t = if lone {
    0
  } else if time_index >= 0 {
    time_index
  } else if requested == "spectre" && n > 1 {
    0
  } else {
    -1
  }
  if requested == "spectre" && is_xy && n > 2 {
    raise Invalid(
      "检测到多对独立 X/Y 列，建议切换为「ViVA CSV」或「自动识别」。",
    )
  }
  if paired && (n < 2 || n % 2 != 0) {
    raise Invalid(
      "ViVA CSV 需要成对的 X/Y 列。共用时间列时请改选「Spectre CSV」。",
    )
  }
  if (paired || t == 0 || requested == "auto") &&
    (frequency_axis(names[0]) || at(units, 0).to_lower().contains("hz")) {
    raise Invalid(
      "检测到频率或扫描轴。FFT 输入应为 tran 瞬态的时间与信号。",
    )
  }
  let format = if paired || shared {
    "viva"
  } else if requested == "spectre" || (requested == "auto" && t >= 0 && n >= 2) {
    "spectre"
  } else {
    "table"
  }
  let specs : Array[Spec] = []
  for i in 0..<n {
    let unit = at(units, i)
    let label = names[i]
    if n > 1 && (if paired { i % 2 == 0 } else { i == t }) {
      specs.push(time_spec(label, unit))
    } else {
      let mut name = label
      if paired || shared {
        let base = axis(label).name
        name = base
        if name == "" && paired {
          let x = axis(names[i - 1]).name
          name = x
        }
        if name == "" {
          name = "波形 " + (if paired { (i + 1) / 2 } else { i }).to_string()
        }
      }
      if name == "" {
        name = "列 " + (i + 1).to_string()
      }
      let u = if unit == "" && volts(label) is Some(_) { label } else { unit }
      specs.push(
        signal(
          name,
          u,
          if paired {
            i - 1
          } else if n > 1 {
            t
          } else {
            -1
          },
          "Re",
        ),
      )
    }
  }
  {
    specs,
    sep,
    first,
    paired,
    format,
    implicit: !has_header && n == 2 && requested == "auto" && !paired,
  }
}
