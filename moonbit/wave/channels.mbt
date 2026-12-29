///|
/// Metadata used by the automatic mapping pass. The column order matches
/// the input file; a negative axis indicates samples without explicit time.
pub(all) struct ChannelHint {
  name : String
  kind : String
  n : Int32
  axis : Int32
  min : Double
  max : Double
  fs : Double
  binary : Bool
  binary_width : Int32
  packed : Int32
}

///|
/// Indices in descending significance order. -1 means missing or ambiguous.
pub(all) struct Bus {
  name : String
  bits : FixedArray[Int32]
  complete : Bool
  n : Int32
}

///|
fn signal_name(raw : String) -> String {
  let (label, unit) = without_unit(raw)
  let u = unit.to_lower()
  let strip = match u {
    "volt" | "voltage" | "v" | "bit" | "logic" | "code" => true
    _ =>
      u.length() == 2 &&
      u.has_suffix("v") &&
      "abcdefghijklmnopqrstuvwxyzµμ".contains_code_unit(u[0])
  }
  let name = if strip { label } else { raw.trim().to_owned() }
  name
  .replace_all(old="\\<", new="<")
  .replace_all(old="\\>", new=">")
  .replace_all(old="\\[", new="[")
  .replace_all(old="\\]", new="]")
}

///|
fn decimal_index(s : StringView) -> Int32? {
  if s.length() == 0 {
    return None
  }
  let mut value = 0
  for i in 0..<s.length() {
    let n = s[i].to_int() - 48
    if n < 0 || n > 9 {
      return None
    }
    // Larger indices can never belong to an input of 24 bits.
    value = Int32::min(1000000, value * 10 + n)
  }
  Some(value)
}

///|
/// Read a single lane suffix without consuming an ADC unit or a bus slice.
/// Supported spellings include D<7>, D[7], D(7), D_7, D.7 and D7.
fn bit_lane(name : String) -> (String, Int32)? {
  let n = name.length()
  if n < 2 {
    return None
  }
  let open = match name[n - 1].to_int() {
    62 => 60
    93 => 91
    41 => 40
    _ => 0
  }
  let stop = if open > 0 { n - 1 } else { n }
  let mut i = stop
  while i > 0 && name[i - 1].to_int() >= 48 && name[i - 1].to_int() <= 57 {
    i -= 1
  }
  guard decimal_index(name[i:stop]) is Some(k) && k <= 255 else { return None }
  if open != 0 {
    if i == 0 || name[i - 1].to_int() != open {
      return None
    }
    i -= 1
  } else if i > 0 && "_.".contains_code_unit(name[i - 1]) {
    i -= 1
  }
  if i == 0 {
    return None
  }
  Some((name[:i].to_owned(), k))
}

///|
fn buses(signals : Array[Int32], names : FixedArray[String]) -> FixedArray[Bus] {
  let nets : Map[String, Map[Int32, Int32]] = Map([])
  for id in signals {
    guard bit_lane(names[id]) is Some((name, bit)) else { continue }
    let pins = nets.get_or_init(name, fn() { Map([]) })
    pins[bit] = if pins.contains(bit) { -1 } else { id }
  }
  let groups : Array[Bus] = []
  for name, pins in nets {
    let n = pins.length()
    if n < 2 {
      continue
    }
    let mut low = 255
    let mut high = 0
    for k in pins.keys() {
      low = Int32::min(k, low)
      high = Int32::max(k, high)
    }
    if high - low >= 24 {
      continue
    }
    let bits = FixedArray::makei(high - low + 1, fn(i) {
      pins.get_or_default(high - i, -1)
    })
    groups.push({
      name,
      bits,
      complete: low == 0 && !bits.iter().any(fn(i) { i < 0 }),
      n,
    })
  }
  groups.sort_by(fn(a, b) {
    if a.complete != b.complete {
      if a.complete {
        -1
      } else {
        1
      }
    } else {
      b.n.compare(a.n)
    }
  })
  FixedArray::from_array(groups[:])
}

///|
fn leaf(name : String) -> String {
  if name.rev_find("/") is Some(i) {
    name[i + 1:].to_owned()
  } else {
    name
  }
}

///|
fn word_range(raw : String) -> (String, Int32) {
  let n = raw.length()
  if n > 4 && (raw.has_suffix(">") || raw.has_suffix("]")) {
    if raw.rev_find_by(fn(c) { c == '<' || c == '[' }) is Some(i) &&
      raw[i + 1:n - 1].split_once(":") is Some((a, b)) &&
      decimal_index(a) is Some(left) &&
      decimal_index(b) is Some(right) {
      return (raw[:i].to_owned(), (left - right).abs() + 1)
    }
  }
  (raw, 0)
}

///|
fn suffix_bus(label : String) -> Bool {
  let name = leaf(label.to_lower())
  let token = if name.rev_find("_") is Some(i) {
    name[i + 1:].to_owned()
  } else {
    name
  }
  match token {
    "d"
    | "b"
    | "q"
    | "bit"
    | "data"
    | "dout"
    | "out"
    | "code"
    | "adc"
    | "db"
    | "bitout"
    | "outb"
    | "do" => true
    _ => false
  }
}

///|
/// A conversion-ready strobe takes precedence over a generic sample clock.
/// A substring inside a signal name, e.g. "invalid", is not a trigger.
fn trigger_rank(label : String) -> Int32 {
  let s = leaf(label)
  let mut result = match s {
    "clk"
    | "ck"
    | "clock"
    | "clks"
    | "clk_s"
    | "sample_clk"
    | "clksamp"
    | "adc_clk"
    | "sclk"
    | "clk_out"
    | "out_clk"
    | "clko"
    | "clkout" => 3
    _ => 0
  }
  let n = s.length()
  for i in 0..<n {
    if i > 0 && !"_.".contains_code_unit(s[i - 1]) {
      continue
    }
    for
      term in ["eoc", "done", "valid", "drdy", "data_ready", "rdy", "conv_done"] {
      if s[i:].strip_prefix(term[:]) is Some(tail) &&
        (tail.length() == 0 || "_.".contains_code_unit(tail[0])) {
        return 4
      }
    }
    for term in ["clk", "clock", "eoc", "valid", "done", "strobe"] {
      if s[i:].strip_prefix(term[:]) is Some(tail) &&
        (tail.length() == 0 || "_.0123456789".contains_code_unit(tail[0])) {
        result = Int32::max(1, result)
      }
    }
  }
  result
}

///|
fn negative_label(pos : String) -> String? {
  if pos.strip_suffix("pos") is Some(prefix) {
    Some(prefix.to_owned() + "neg")
  } else if pos.strip_suffix("p") is Some(prefix) {
    Some(prefix.to_owned() + "n")
  } else if pos.strip_suffix("+") is Some(prefix) {
    Some(prefix.to_owned() + "-")
  } else {
    None
  }
}

///|
fn differential(name : String) -> Bool {
  for k in ["out", "adc", "diff", "vp", "vm", "dac"] {
    if name.contains(k[:]) {
      return true
    }
  }
  false
}

///|
/// Recommended initial mapping. A user can still override every field
/// before acquiring the first record. Clock and minus are -1 if absent.
pub(all) struct Recommendation {
  mode : String
  index : Int32
  minus : Int32
  bits : Int32
  mapping : FixedArray[Int32]
  clock : Int32
  sampling : String
  time : Int32
  logic : Double
  threshold : Double
  buses : FixedArray[Bus]
}

///|
fn middle(c : ChannelHint) -> Double {
  if c.max.is_finite() && c.max > c.min {
    c.min * 0.5 + c.max * 0.5
  } else {
    0.5
  }
}

///|
/// Infer the initial plan using only metadata. Prefer an explicit packed
/// word, then a complete named bus, a differential pair, or a single trace.
pub fn recommend(cols : FixedArray[ChannelHint]) -> Recommendation? {
  let signals : Array[Int32] = []
  let names = FixedArray::makei(cols.length(), fn(i) {
    signal_name(cols[i].name)
  })
  let lower = FixedArray::makei(cols.length(), fn(i) { names[i].to_lower() })
  let ids : Map[String, Int32] = Map([])
  let mut clock = -1
  let mut best = 0
  let mut packed = -1
  let mut output = -1
  for i in 0..<cols.length() {
    let c = cols[i]
    if c.kind == "time" || c.n <= 0 {
      continue
    }
    signals.push(i)
    if !ids.contains(lower[i]) {
      ids[lower[i]] = i
    }
    let score = trigger_rank(lower[i])
    if c.axis >= 0 && c.min < c.max && score > best {
      clock = i
      best = score
    }
    let name = leaf(lower[i])
    let named = match word_range(name).0 {
      "word" | "code" | "dout" | "data" | "out" | "bus" | "adc_out" => true
      _ => false
    }
    if packed < 0 && (c.kind == "bus" || c.packed > 0 || (named && c.binary)) {
      packed = i
    }
    if output < 0 {
      match name {
        "adc_out"
        | "out"
        | "code"
        | "vout"
        | "dout"
        | "data"
        | "adc"
        | "output" => output = i
        _ => ()
      }
    }
  }
  if signals.is_empty() {
    return None
  }
  let mut plus = -1
  let mut minus = -1
  for i in signals {
    if negative_label(lower[i]) is Some(label) &&
      ids.get(label) is Some(neg) &&
      differential(lower[i]) {
      plus = i
      minus = neg
      break
    }
  }
  let groups = buses(signals, names)
  let mut mapping : FixedArray[Int32] = []
  if packed < 0 {
    for bus in groups {
      if bus.complete && suffix_bus(bus.name) {
        mapping = bus.bits
        break
      }
    }
  }
  let first = if signals[0] == clock && signals.length() > 1 {
    signals[1]
  } else {
    signals[0]
  }
  let index = if packed >= 0 {
    packed
  } else if mapping.length() > 0 {
    mapping[0]
  } else if plus >= 0 {
    plus
  } else if output >= 0 {
    output
  } else {
    first
  }
  let main = cols[index]
  let mut mode = "volt"
  let mut bits = 12
  if packed >= 0 {
    mode = if main.kind == "bus" || main.binary { "binary" } else { "unsigned" }
    if main.packed > 0 {
      bits = main.packed
    } else if main.binary_width > 0 {
      bits = main.binary_width
    }
  } else if mapping.length() > 0 {
    mode = "bits"
    bits = mapping.length()
  } else if plus >= 0 {
    mode = "diff"
  } else {
    let (word, width) = word_range(leaf(lower[index]))
    let numeric = match word {
      "code" | "word" | "dout" | "adc_code" | "data" | "码字" => true
      _ => false
    }
    if numeric &&
      main.max > 2.0 &&
      main.max.is_finite() &&
      main.min.is_finite() &&
      main.max.floor() == main.max &&
      main.min.floor() == main.min {
      let signed = main.min < 0.0
      mode = if signed { "signed" } else { "unsigned" }
      let span = if signed {
        Double::max(-main.min, main.max + 1.0) * 2.0
      } else {
        main.max + 1.0
      }
      bits = if width > 0 {
        width
      } else if span > 16777216.0 {
        24
      } else {
        @math.log2(span).ceil().to_int()
      }
    }
  }
  let digital = mode != "volt" && mode != "diff"
  let uniform = main.axis >= 0 &&
    main.axis < cols.length() &&
    cols[main.axis].fs > 0.0
  let edge = clock >= 0 &&
    clock != index &&
    main.axis >= 0 &&
    (digital || !uniform)
  let threshold = middle(if clock >= 0 { cols[clock] } else { main })
  for id in signals {
    if id == index {
      continue
    }
    if minus < 0 && id != clock {
      minus = id
    }
    if clock < 0 && cols[id].axis >= 0 {
      // The initial negative-lane fallback does not exclude the proposed
      // clock unless it was identified by name during the scoring pass.
      clock = id
    }
  }
  Some({
    mode,
    index,
    minus,
    bits: Int32::max(1, Int32::min(24, bits)),
    mapping,
    clock,
    sampling: if edge {
      "edge"
    } else {
      "rows"
    },
    time: if main.axis >= 0 {
      -2
    } else {
      -1
    },
    logic: middle(main),
    threshold,
    buses: groups,
  })
}

///|
pub fn indexed_bits(
  time_columns : FixedArray[Bool],
  start : Int32,
  bits : Int32,
) -> FixedArray[Int32] {
  let ids : Array[Int32] = []
  for id in Int32::max(0, start)..<time_columns.length() {
    if ids.length() >= bits {
      break
    }
    if !time_columns[id] {
      ids.push(id)
    }
  }
  FixedArray::from_array(ids[:])
}

///|
pub fn channel_ids(
  mode : String,
  index : Int32,
  minus : Int32,
  msb : Bool,
  mapping : FixedArray[Int32],
) -> FixedArray[Int32] {
  if mode == "diff" {
    return [index, minus]
  }
  if mode != "bits" {
    return [index]
  }
  if msb {
    return mapping
  }
  FixedArray::makei(mapping.length(), fn(i) {
    mapping[mapping.length() - 1 - i]
  })
}

///|
pub fn clock_score(name : String) -> Int32 {
  trigger_rank(signal_name(name).to_lower())
}
