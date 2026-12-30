///|
/// Decision files may use one shared sampling axis or synchronized,
/// separately saved X columns. A negative axis represents plain rows.
pub(all) struct DecisionField {
  name : String
  values : FixedArray[Double]
  axis : Int32
  scale : Double
}

///|
fn decision_name(name : String) -> String {
  let mut label = name.trim()
  if label.has_prefix("/") {
    label = label[1:]
  }
  let upper = label.to_upper()
  if upper.has_suffix("[V]") || upper.has_suffix("(V)") {
    upper[:upper.length() - 3].trim_end().to_owned()
  } else {
    upper.to_owned()
  }
}

///|
fn synchronized(
  fields : FixedArray[DecisionField],
  a : Int32,
  b : Int32,
  n : Int32,
) -> Bool {
  if a == b {
    return a < 0 || (a < fields.length() && fields[a].values.length() == n)
  }
  if a < 0 || b < 0 || a >= fields.length() || b >= fields.length() {
    return false
  }
  let left = fields[a]
  let right = fields[b]
  if left.values.length() != n || right.values.length() != n {
    return false
  }
  for i in 0..<n {
    let d = left.values[i] * left.scale - right.values[i] * right.scale
    if !d.is_finite() || d.abs() >= 1.0e-15 {
      return false
    }
  }
  true
}

///|
/// Recover each bit decision in time order, never infer it from DOUT.
/// An independent validation record must also agree with the SAR clock.
pub fn read_decisions(
  network : Network,
  fields : FixedArray[DecisionField],
  reference : Bool,
  name : String,
) -> Result[Records, String] {
  let ids : Map[String, Int32] = Map([])
  for i in 0..<fields.length() {
    let key = decision_name(fields[i].name)
    ids[key] = if ids.contains(key) { -1 } else { i }
  }
  let decisions : Array[DecisionField] = []
  let mut vin = None
  for i in 0..<(network.n + (if reference { 1 } else { 0 })) {
    let key = if i == network.n { "VIN" } else { "D" + (i + 1).to_string() }
    let id = ids.get_or_default(key, -1)
    if id < 0 {
      return Err(
        "需要唯一的 " +
        key +
        " 列。请按每次转换一行导出判决，最终 DOUT 无法恢复逐次判决。",
      )
    }
    if key == "VIN" {
      vin = Some(fields[id].values)
    }
    decisions.push(fields[id])
  }
  if decisions.is_empty() {
    return Err("缺少判决数据。")
  }
  let n = decisions[0].values.length()
  if n < 64 || n > 65536 {
    return Err("校准文件需要 64–65,536 行。")
  }
  let axis = decisions[0].axis
  if axis >= 0 && !reference {
    let message = "验证时间间隔与设计采样率不符，请检查时标或重新等间距取样。"
    if axis >= fields.length() {
      return Err(message)
    }
    let column = fields[axis]
    let t = column.values
    if t.length() != n {
      return Err(message)
    }
    let period = 1.0e-6 / network.c.fs
    for i in 0..<n {
      if !t[i].is_finite() ||
        (
          i > 0 &&
          ((t[i] - t[i - 1]) * column.scale / period - 1.0).abs() > 0.005
        ) {
        return Err(message)
      }
    }
  }
  for item in decisions {
    if item.values.length() != n {
      return Err("各列长度必须一致。")
    }
    if !synchronized(fields, axis, item.axis, n) {
      return Err(
        "独立时间轴未对齐，请先按转换时刻输出判决。",
      )
    }
  }
  pack_decisions(
    network,
    FixedArray::makei(network.n, fn(i) { decisions[i].values }),
    vin,
    name,
  )
}

///|
/// Read a manually entered decision-weight list. Consecutive separators
/// and their full-width variants are interchangeable.
pub fn parse_weights(
  text : String,
  parse : (String) -> Double,
) -> FixedArray[Double]? {
  let raw = text.trim().to_owned()
  if raw == "" {
    return None
  }
  let values : Array[Double] = []
  let token = StringBuilder()
  fn append() -> Bool {
    let s = token.to_string()
    let v = if s == "" { 0.0 } else { parse(s) }
    if !v.is_finite() {
      return false
    }
    token.reset()
    values.push(v)
    true
  }
  let mut separating = false
  for c in raw {
    if c.is_whitespace() || c is (',' | '，' | ';' | '；') {
      if !separating && !append() {
        return None
      }
      separating = true
    } else {
      separating = false
      token.write_char(c)
    }
  }
  if !append() {
    return None
  }
  Some(FixedArray::from_array(values[:]))
}

///|
/// Consume the same columns as the text and MAT readers. The columns
/// share their sample buffers with the importer. D1 is the first physical
/// comparison. Training requires VIN, validation uses decisions only.
pub fn Network::decisions(
  self : Network,
  columns : FixedArray[@wave.Column],
  training~ : Bool,
  name~ : String = "",
) -> Result[Records, String] {
  let fields : FixedArray[DecisionField] = FixedArray::makei(columns.length(), fn(
    i,
  ) {
    let c = columns[i]
    {
      name: c.name,
      values: c.v,
      axis: c.clock,
      scale: if c.scale == 0.0 {
        1.0
      } else {
        c.scale
      },
    }
  })
  read_decisions(self, fields, training, name)
}
