///|
priv struct Blocks {
  pages : Array[FixedArray[Double]]
  mut size : Int32
}

///|
fn blocks() -> Blocks {
  { pages: [], size: 0, }
}

///|
fn Blocks::put(self : Blocks, x : Double) -> Unit {
  let pos = self.size & 8191
  if pos == 0 {
    self.pages.push(@dsp.zeroes(8192))
  }
  self.pages[self.pages.length() - 1][pos] = x
  self.size = self.size + 1
}

///|
fn Blocks::finish(self : Blocks, n : Int32) -> FixedArray[Double] {
  let out = @dsp.zeroes(n)
  for i = 0; i * 8192 < n; i = i + 1 {
    let start = i * 8192
    let len = Int32::min(8192, n - start)
    for k in 0..<len {
      out[start + k] = self.pages[i][k]
    }
  }
  self.pages.clear()
  out
}

///|
priv struct Sink {
  spec : Spec
  numbers : Blocks
  mut binary : Blocks?
  mut hex : Blocks?
  mut bits : Int32
  mut letters : Bool
  mut last : Int32
  mut binary_digits : Bool
  mut packed : Int32
}

///|
fn Sink::new(spec : Spec) -> Sink {
  let alternate = spec.kind != "time" && spec.kind != "bus"
  {
    spec,
    numbers: blocks(),
    binary: if alternate {
      Some(blocks())
    } else {
      None
    },
    hex: if alternate {
      Some(blocks())
    } else {
      None
    },
    bits: 0,
    letters: false,
    last: 0,
    binary_digits: false,
    packed: 0,
  }
}

///|
/// Accumulate alternative readings only until a token rules them out.
/// A leading zero remains significant when estimating the bus width.
fn Sink::append(self : Sink, raw : String) -> Unit {
  let spec = self.spec
  if raw != "" {
    self.last = self.numbers.size + 1
  }
  if spec.kind == "time" {
    self.numbers.put(read_value(raw, spec.scale))
    return
  }
  let code = if raw.contains_any(chars="'xXbB") { digital(raw) } else { None }
  if code is Some(c) {
    self.packed = Int32::max(self.packed, c.width)
  }
  let b = if raw.contains_char('_') {
    raw.replace_all(old="_", new="")
  } else {
    raw
  }
  let len = b.length()
  let bin = if len > 0 && len <= 24 {
    radix_number(b, 2)
  } else {
    @double.not_a_number
  }
  if spec.kind == "bus" {
    if bin.is_finite() {
      self.bits = Int32::max(self.bits, len)
    }
    self.numbers.put(
      match code {
        Some(c) => c.value
        None => bin
      },
    )
    return
  }
  self.numbers.put(
    (match code {
      Some(c) => c.value
      None => read_value(raw, spec.mult)
    }) *
    spec.mult,
  )
  if self.binary is None && self.hex is None {
    return
  }
  let mut unknown = blank(raw)
  if !unknown && raw.contains_any(chars="xXzZ") {
    unknown = true
    for ch in b {
      if !"01xXzZ".contains_char(ch) {
        unknown = false
        break
      }
    }
  }
  if self.binary is Some(buf) {
    if unknown {
      buf.put(@double.not_a_number)
    } else if bin.is_finite() {
      buf.put(bin)
      self.bits = Int32::max(self.bits, len)
      if len > 1 {
        self.binary_digits = true
      }
    } else if code is Some({ base: 2, value, .. }) {
      buf.put(value)
    } else {
      self.binary = None
    }
  }
  if self.hex is Some(buf) {
    let hex = if len >= 1 && len <= 6 {
      radix_number(b, 16)
    } else {
      @double.not_a_number
    }
    if unknown {
      buf.put(@double.not_a_number)
    } else if code is Some({ base: 16, value, .. }) {
      buf.put(value)
    } else if hex.is_finite() {
      buf.put(hex)
    } else {
      self.hex = None
    }
    if b.contains_any(chars="abcdefABCDEF") {
      self.letters = true
    }
  }
}

///|
/// Clock indices are zero based, with -1 for no clock. A zero width and an
/// empty alternative buffer indicate an unavailable interpretation.
pub(all) struct Column {
  name : String
  kind : String
  unit : String
  clock : Int32
  scale : Double
  v : FixedArray[Double]
  binary : FixedArray[Double]
  binary_width : Int32
  hex : FixedArray[Double]
  packed : Int32
}

///|
fn Sink::finish(self : Sink, n : Int32) -> Column {
  let spec = self.spec
  let binary = match self.binary {
    Some(buf) if self.binary_digits => buf.finish(n)
    _ => @dsp.zeroes(0)
  }
  let hex = match self.hex {
    Some(buf) if self.letters => buf.finish(n)
    _ => @dsp.zeroes(0)
  }
  {
    name: spec.name,
    kind: spec.kind,
    unit: spec.unit,
    clock: spec.clock,
    scale: spec.scale,
    v: self.numbers.finish(n),
    binary,
    binary_width: if spec.kind == "bus" || self.binary is Some(_) {
      self.bits
    } else {
      -1
    },
    hex,
    packed: self.packed,
  }
}

///|
pub(all) struct Wave {
  cols : FixedArray[Column]
  format : String
  rows : Int32
  implicit : Bool
  notices : FixedArray[String]
}

///|
struct Reader {
  requested : String
  pre : Array[String]
  mut layout : Layout?
  mut sinks : Array[Sink]
  mut rows : Int32
  mut line : Int32
  mut closed : Bool
}

///|
pub fn Reader::new(requested : String) -> Reader {
  {
    requested,
    pre: [],
    layout: None,
    sinks: [],
    rows: 0,
    line: 0,
    closed: false,
  }
}

///|
fn Reader::row(
  self : Reader,
  layout : Layout,
  line : String,
  number : Int32,
) -> Unit raise ParseError {
  let s = line.trim().to_owned()
  if s == "" || is_comment(s) {
    return
  }
  let raw = if layout.sep == "\t" {
    line.trim_end(chars="\r").to_owned()
  } else {
    s
  }
  let cells = fields(raw, layout.sep)
  let n = self.sinks.length()
  if cells.length() == n + 1 && cells[n] == "" {
    ignore(cells.pop())
  }
  if layout.paired && cells.length() < n && cells.length() % 2 == 0 {
    while cells.length() < n {
      cells.push("")
      cells.push("")
    }
  }
  if cells.length() != n {
    raise Invalid(
      "第 " +
      number.to_string() +
      " 行有 " +
      cells.length().to_string() +
      " 列，期望 " +
      n.to_string() +
      " 列。请核对分隔符和导出格式。",
    )
  }
  self.rows = self.rows + 1
  if self.rows > 8388608 || self.rows > 20000000 / n {
    raise Invalid(
      "波形过大。单文件最多 838 万行和 2,000 万个数值，请按时间段或信号分批导出。",
    )
  }
  for i in 0..<n {
    self.sinks[i].append(cells[i])
  }
}

///|
fn Reader::setup(self : Reader) -> Layout raise ParseError {
  let layout = inspect_header(self.pre, self.requested)
  if layout.specs.length() == 0 || layout.specs.length() > 256 {
    raise Invalid("请将文件限制在 1 至 256 列之间。")
  }
  self.layout = Some(layout)
  self.sinks = layout.specs.map(Sink::new)
  for i in layout.first..<self.pre.length() {
    self.row(layout, self.pre[i], i + 1)
  }
  self.pre.clear()
  layout
}

///|
pub fn Reader::push(self : Reader, line : String) -> Unit raise ParseError {
  if self.closed {
    raise Invalid("读取已结束")
  }
  self.line = self.line + 1
  if line.length() > 1048576 {
    raise Invalid(
      "单行数据过长。请导出每行一个时间点的文本文件。",
    )
  }
  match self.layout {
    Some(layout) => self.row(layout, line, self.line)
    None => {
      self.pre.push(
        if line.has_prefix("\uFEFF") {
          line[1:].to_owned()
        } else {
          line
        },
      )
      if self.pre.length() >= 96 {
        ignore(self.setup())
      }
    }
  }
}

///|
pub fn Reader::finish(self : Reader) -> Wave raise ParseError {
  if self.closed {
    raise Invalid("读取已结束")
  }
  self.closed = true
  let layout = match self.layout {
    Some(v) => v
    None => self.setup()
  }
  if self.rows == 0 {
    raise Invalid("未读取到采样点。")
  }
  let notices : Array[String] = []
  let mut ragged = false
  let cols = FixedArray::makei(self.sinks.length(), fn(i) {
    let size = if layout.paired {
      let j = i / 2 * 2
      Int32::max(self.sinks[j].last, self.sinks[j + 1].last)
    } else {
      self.rows
    }
    if size < self.rows {
      ragged = true
    }
    self.sinks[i].finish(size)
  })
  if layout.implicit {
    let x = cols[0].v
    let n = x.length()
    let mut plausible = n > 1 &&
      x[0] >= 0.0 &&
      x[n - 1] > x[0] &&
      x[n - 1] - x[0] < (n - 1).to_double()
    for i = 1; i < n && plausible; i = i + 1 {
      plausible = x[i] >= x[i - 1]
    }
    if plausible {
      cols[0] = { ..cols[0], kind: "time", scale: 1.0, unit: "s", }
      cols[1] = { ..cols[1], clock: 0, }
      notices.push(
        "无表头，推测第 1 列为时间（秒）。请核对时间单位。",
      )
    }
  }
  if ragged {
    notices.push(
      "各信号长度不同。已保留各自时间轴，并移除末尾的空白列对。",
    )
  }
  {
    cols,
    format: layout.format,
    rows: self.rows,
    implicit: layout.implicit,
    notices: FixedArray::from_array(notices[:]),
  }
}

///|
pub fn parse(text : String, requested : String) -> Wave raise ParseError {
  let r = Reader::new(requested)
  let mut start = 0
  let mut i = 0
  while i < text.length() {
    let c = text[i].to_int()
    if c == 10 || c == 13 {
      r.push(text[start:i].to_owned())
      if c == 13 && i + 1 < text.length() && text[i + 1].to_int() == 10 {
        i = i + 1
      }
      start = i + 1
    }
    i = i + 1
  }
  r.push(text[start:].to_owned())
  r.finish()
}
