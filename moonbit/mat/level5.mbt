///|
#derive(Debug)
pub suberror MatError {
  Invalid(String)
}

///|
/// A real column in acquisition order. Dense row vectors are also accepted.
pub(all) struct Column {
  name : String
  v : FixedArray[Double]
}

///|
priv struct Element {
  kind : Int32
  start : Int32
  length : Int32
  next : Int32
}

///|
/// Read a regular or small-data tag within its parent element. Check unsigned
/// byte counts before narrowing to a signed offset.
fn element(b : Bytes, at : Int32, limit : Int32) -> Element raise MatError {
  if at < 0 || at > limit - 8 {
    raise Invalid("MAT 数据块不完整。")
  }
  guard b[at:] is [u16le(tag), u16le(s), u32le(length), ..] else {
    raise Invalid("MAT 数据块不完整。")
  }
  let kind = tag.reinterpret_as_int()
  let small = s.reinterpret_as_int()
  if small > 4 {
    raise Invalid("MAT 文件结构不兼容。")
  }
  if small != 0 {
    return { kind, start: at + 4, length: small, next: at + 8, }
  }
  if length > (limit - at - 8).reinterpret_as_uint() {
    raise Invalid("MAT 文件结构不兼容。")
  }
  let n = length.reinterpret_as_int()
  // miCOMPRESSED streams are unpadded.
  let stride = if kind == 15 { n } else { (n + 7) / 8 * 8 }
  { kind, start: at + 8, length: n, next: at + 8 + stride, }
}

///|
fn width(kind : Int32) -> Int32 {
  match kind {
    1 | 2 => 1
    3 | 4 => 2
    5 | 6 | 7 => 4
    9 | 12 | 13 => 8
    _ => 0
  }
}

///|
fn number(k : Int32, s : BytesView) -> Double {
  match (k, s) {
    (1, [v, ..]) => {
      let n = v.to_int()
      (if n >= 128 { n - 256 } else { n }).to_double()
    }
    (2, [v, ..]) => v.to_int().to_double()
    (3, [i16le(v), ..]) => v.to_double()
    (4, [u16le(v), ..]) => v.to_double()
    (5, [i32le(v), ..]) => v.to_double()
    (6, [u32le(v), ..]) => v.to_double()
    (7, [u32le(v), ..]) => Float::reinterpret_from_uint(v).to_double()
    (9, [u64le(v), ..]) => v.reinterpret_as_double()
    (12, [i64le(v), ..]) => v.to_double()
    (13, [u64le(v), ..]) => v.to_double()
    _ => @double.not_a_number
  }
}

///|
priv struct Budget {
  mut cells : Int32
  mut bytes : Int32
  columns : Array[Column]
}

///|
fn matrix(b : Bytes, item : Element, budget : Budget) -> Unit raise MatError {
  let end = item.start + item.length
  let flags = element(b, item.start, end)
  let dims = element(b, flags.next, end)
  let name = element(b, dims.next, end)
  guard flags.length >= 4 && b[flags.start:] is [u32le(mask), ..] else {
    raise Invalid("MAT 数据块不完整。")
  }
  let class_id = mask.reinterpret_as_int() & 255
  if class_id < 6 ||
    class_id > 15 ||
    (mask.reinterpret_as_int() & 2048) != 0 ||
    dims.length != 8 {
    return
  }
  let data = element(b, name.next, end)
  guard b[dims.start:] is [u32le(r), u32le(c), ..] else {
    raise Invalid("MAT 数据块不完整。")
  }
  let size = width(data.kind)
  if size == 0 || r == 0U || c == 0U {
    return
  }
  if r.to_double() * c.to_double() * size.to_double() != data.length.to_double() {
    return
  }
  let rows = r.reinterpret_as_int()
  let cols = c.reinterpret_as_int()
  let transpose = rows == 1 || (rows < 64 && cols >= 64)
  let n = if transpose { cols } else { rows }
  let count = if transpose { rows } else { cols }
  if n < 64 {
    return
  }
  if n > 2097152 || count > 128 || n * count > 5000000 - budget.cells {
    raise Invalid("MAT 数组过大，请先减少行数或变量。")
  }
  budget.cells += n * count
  let label = @utf8.decode_lossy(b[name.start:name.start + name.length])
  for j in 0..<count {
    let v = @dsp.zeroes(n)
    for i in 0..<n {
      let k = if transpose { i * rows + j } else { j * rows + i }
      v[i] = number(data.kind, b[data.start + size * k:])
    }
    let name = if count == 1 {
      label
    } else {
      label + " [" + (j + 1).to_string() + "]"
    }
    budget.columns.push({ name, v, })
  }
}

///|
/// Decode little-endian level-5 files. The optional inflater receives the
/// original buffer, start offset, packed length and remaining output budget.
/// A caller can read ordinary files without depending on a zlib package.
pub fn read_mat(
  bytes : Bytes,
  inflate? : (Bytes, Int32, Int32, Int32) -> Bytes,
) -> FixedArray[Column] raise MatError {
  if bytes.length() < 128 ||
    bytes[126] != 73 ||
    bytes[127] != 77 ||
    bytes[125] != 1 {
    raise Invalid(
      "支持小端 MATLAB v5–v7.2 实数矩阵。v7.3 或结构体请另存为 CSV。",
    )
  }
  let budget : Budget = { cells: 0, bytes: 48 * 1024 * 1024, columns: [], }
  fn parse_all(
    b : Bytes,
    offset : Int32,
    compressed : Bool,
  ) -> Unit raise MatError {
    let mut at = offset
    while at <= b.length() - 8 {
      let item = element(b, at, b.length())
      if item.kind == 15 {
        if compressed {
          raise Invalid("不支持嵌套压缩。")
        }
        guard inflate is Some(decode) else {
          raise Invalid("压缩 MAT 需要提供 zlib 解码器。")
        }
        let all = decode(b, item.start, item.length, budget.bytes)
        if all.length() > budget.bytes {
          raise Invalid("解压后超过 48 MB。")
        }
        budget.bytes -= all.length()
        parse_all(all, 0, true)
      } else if item.kind == 14 && item.length >= 48 {
        matrix(b, item, budget)
      }
      at = item.next
    }
  }
  parse_all(bytes, 128, false)
  if budget.columns.is_empty() {
    raise Invalid("未找到包含 64 个以上样本的二维实数数组。")
  }
  FixedArray::from_array(budget.columns[:])
}
