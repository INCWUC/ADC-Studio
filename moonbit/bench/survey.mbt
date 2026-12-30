///|
/// Token boundaries are relevant for e.g. SS vs ISSCC. The text-assisted
/// NS-SAR candidate rule deliberately remains distinct from architecture tags.
fn words(text : String) -> Array[String] {
  let out : Array[String] = []
  let buffer = StringBuilder()
  for c in text {
    let v = c.to_int()
    if (v >= 97 && v <= 122) || (v >= 48 && v <= 57) || v == 95 {
      buffer.write_char(c)
    } else {
      let name = buffer.to_string()
      if name != "" {
        out.push(name)
        buffer.reset()
      }
    }
  }
  let name = buffer.to_string()
  if name != "" {
    out.push(name)
  }
  out
}

///|
/// Allow whitespace and hyphens only between the terms, e.g. "NS - SAR".
fn pair(text : String, first : StringView, second : StringView) -> Bool {
  let mut tail = text[:]
  while tail.find(first) is Some(i) {
    tail = tail[i + first.length():]
    if tail
      .trim_start_by(fn(c) { c == '-' || c.is_whitespace() || c == '\uFEFF' })
      .has_prefix(second) {
      return true
    }
  }
  false
}

///|
/// A hybrid work point may belong to multiple families. Retain priority
/// order to give each point one consistent colour in unfiltered plots.
pub fn classify(architecture : String, title : String) -> FixedArray[String] {
  let arch = architecture.to_lower()
  let terms = words(arch)
  let raw = title.to_lower()
  let tags : Array[String] = []
  if (arch.contains("sar") || raw.contains("sar")) &&
    (
      pair(raw, "noise", "shap") ||
      pair(raw, "ns", "sar") ||
      pair(raw, "sar", "ns")
    ) {
    tags.push("NS-SAR")
  }
  if pair(arch, "single", "slope") || terms.contains("ss") {
    tags.push("SS")
  }
  if arch.contains("pipe") {
    tags.push("Pipeline")
  }
  if terms.contains("sdct") || terms.contains("sdsc") || terms.contains("sddt") {
    tags.push("ΣΔ")
  }
  if terms.contains("sar") {
    tags.push("SAR")
  }
  if arch.contains("flash") {
    tags.push("Flash")
  }
  if terms.contains("vco") {
    tags.push("VCO")
  }
  if arch.contains("folding") {
    tags.push("Folding")
  }
  if arch.contains("two-step") {
    tags.push("Two-Step")
  }
  if arch.contains("time-based") {
    tags.push("Time-based")
  }
  if arch.contains("incremental") {
    tags.push("Incremental")
  }
  if arch.contains("subranging") {
    tags.push("Subranging")
  }
  if arch.contains("algorithmic") {
    tags.push("Algorithmic")
  }
  if terms.contains("ti") {
    tags.push("TI")
  }
  if tags.length() == 0 {
    tags.push("其他")
  }
  FixedArray::from_array(tags[:])
}

///|
pub(all) struct Row {
  fs : Double
  bw : Double
  index : Int32
  tags : FixedArray[String]
  year : Int32
  venue : String
}

///|
pub(all) struct Filter {
  types : FixedArray[String]
  all : Bool
  venue : String
  since : Int32
  fsLow : Double
  fsHigh : Double
  bwLow : Double
  bwHigh : Double
}

///|
pub fn matches(row : Row, filter : Filter) -> Bool {
  if row.year < filter.since ||
    (filter.venue != "all" && row.venue != filter.venue) {
    return false
  }
  if !(row.fs >= filter.fsLow &&
    row.fs <= filter.fsHigh &&
    row.bw >= filter.bwLow &&
    row.bw <= filter.bwHigh) {
    return false
  }
  if filter.types.length() == 0 {
    return true
  }
  for tag in filter.types {
    let found = row.tags.iter().any(fn(k) { k == tag })
    if filter.all && !found {
      return false
    }
    if !filter.all && found {
      return true
    }
  }
  filter.all
}

///|
pub(all) struct Proximity {
  worst : Double
  other : Double
}

///|
/// Symmetric multiplicative distance, independent of frequency units.
/// Bound each axis separately rather than conflating fs and effective BW.
pub fn proximity(
  fs : Double,
  bw : Double,
  fs_ref : Double,
  bw_ref : Double,
) -> Proximity {
  let speed = Double::max(fs / fs_ref, fs_ref / fs)
  let width = Double::max(bw / bw_ref, bw_ref / bw)
  { worst: Double::max(speed, width), other: Double::min(speed, width), }
}

///|
priv struct Match {
  distance : Proximity
  position : Int32
  index : Int32
}

///|
/// Return positions in the supplied slice. A stable source row id is used
/// only for tie breaking; it need not be a valid index into the slice.
pub fn neighbors(
  rows : FixedArray[Row],
  fs : Double,
  bw : Double,
  factor : Double,
) -> FixedArray[Int32] {
  let candidates : Array[Match] = []
  if fs <= 0.0 || bw <= 0.0 || factor < 1.0 {
    return []
  }
  for i in 0..<rows.length() {
    let r = rows[i]
    if !(r.fs > 0.0 && r.bw > 0.0) {
      continue
    }
    let d = proximity(r.fs, r.bw, fs, bw)
    if d.worst <= factor * (1.0 + 1.0e-12) {
      candidates.push({ distance: d, position: i, index: r.index, })
    }
  }
  candidates.sort_by(fn(a, b) {
    let k = a.distance.worst.compare(b.distance.worst)
    if k != 0 {
      return k
    }
    let k = a.distance.other.compare(b.distance.other)
    if k != 0 {
      return k
    }
    a.index.compare(b.index)
  })
  FixedArray::makei(candidates.length(), fn(i) { candidates[i].position })
}

///|
pub(all) struct Distribution {
  count : Int32
  median : Double
}

///|
/// Missing values use NaN at the numerical boundary. Power and Walden
/// also need positive values to represent a point on a logarithmic axis.
pub fn distribution(
  values : FixedArray[Double],
  logarithmic : Bool,
) -> Distribution {
  let valid : Array[Double] = []
  for v in values {
    if v.is_finite() && (!logarithmic || v > 0.0) {
      valid.push(v)
    }
  }
  valid.sort()
  let n = valid.length()
  {
    count: n,
    median: if n > 0 {
      (valid[(n - 1) / 2] + valid[n / 2]) / 2.0
    } else {
      @double.not_a_number
    },
  }
}

///|
pub(all) struct SearchOrder {
  positions : FixedArray[Int32]
  peers : FixedArray[Int32]
}

///|
/// Maintain independent orders for the bibliography and its benchmark
/// neighbors. Both return positions in the input slice. Missing values
/// retain the survey's historical ranking conventions.
pub fn research_order(
  rows : FixedArray[Row],
  filter : Filter,
  axis : String,
  metric : (Int32, String) -> Double,
  design : DesignPoint?,
  factor : Double,
  near : Bool,
) -> SearchOrder {
  let subset : Array[Row] = []
  let source : Array[Int32] = []
  for i in 0..<rows.length() {
    if matches(rows[i], filter) {
      subset.push(rows[i])
      source.push(i)
    }
  }
  let data = FixedArray::from_array(subset[:])
  fn nearby(d : DesignPoint, limit : Double) -> FixedArray[Int32] {
    let ids = neighbors(data, d.fs, d.bw, limit)
    FixedArray::makei(ids.length(), fn(i) { source[ids[i]] })
  }
  let peers : FixedArray[Int32] = match design {
    Some(d) => nearby(d, factor)
    None => []
  }
  if axis == "nearest" && design is Some(d) {
    let positions = if near { peers } else { nearby(d, @double.infinity) }
    return { positions, peers, }
  }
  let selected = FixedArray::make(rows.length(), !near)
  if near {
    for k in peers {
      selected[k] = true
    }
  }
  let order = source.iter().filter(fn(i) { selected[i] }).to_array()
  if axis is ("sndr" | "power" | "fs" | "bw" | "schreier") {
    let keys = FixedArray::make(rows.length(), 0.0)
    for i in order {
      let v = match axis {
        "fs" => rows[i].fs
        "bw" => rows[i].bw
        _ => metric(i, axis)
      }
      keys[i] = if v.is_finite() {
        v
      } else if axis == "power" {
        @double.infinity
      } else if axis == "sndr" {
        -1.0
      } else {
        0.0
      }
    }
    order.sort_by(fn(i, j) {
      let k = if axis == "power" {
        keys[i].compare(keys[j])
      } else {
        keys[j].compare(keys[i])
      }
      if k == 0 {
        i.compare(j)
      } else {
        k
      }
    })
  }
  { positions: FixedArray::from_array(order[:]), peers, }
}
