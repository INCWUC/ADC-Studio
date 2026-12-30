///|
/// Project blocks are byte ranges, not array indices. Keep offsets as
/// doubles to address files larger than a signed 32-bit element count.
struct Manifest {
  start : Double
  size : Double
  modern : Bool
  mut cursor : Double
  mut blocks : Int32
  mut vectors : Int32
}

///|
pub fn Manifest::open(header : Bytes, size : Double) -> Manifest? {
  if header.length() != 12 ||
    size < 12.0 ||
    !size.is_finite() ||
    size > 9007199254740991.0 ||
    size.floor() != size {
    return None
  }
  let version = header[:8]
  if version != b"ADCP04\r\n"[:] && version != b"ADCP06\r\n"[:] {
    return None
  }
  guard header[8:] is [u32le(n)] else { return None }
  if n == 0U || n > 8388608U {
    return None
  }
  let start = 12.0 + n.to_double()
  if start > size {
    return None
  }
  Some({
    start,
    size,
    modern: header[5] == 54,
    cursor: start,
    blocks: 0,
    vectors: 0,
  })
}

///|
pub fn Manifest::begin(self : Manifest) -> Double {
  self.start
}

///|
pub fn Manifest::complete(self : Manifest) -> Bool {
  self.cursor == self.size
}

///|
pub fn Manifest::empty(self : Manifest) -> Bool {
  self.blocks == 0
}

///|
pub fn Manifest::can_reference(self : Manifest, index : Int32) -> Bool {
  self.modern && index >= 0 && index < self.blocks
}

///|
pub fn Manifest::allows_demos(self : Manifest) -> Bool {
  self.modern
}

///|
/// Validate the entire descriptor before reserving a range. An invalid
/// range leaves the cursor unchanged. Reference blocks never advance it.
pub fn Manifest::take(
  self : Manifest,
  kind : String,
  offset : Double,
  size : Double,
  checksum : Double?,
) -> Double? {
  if self.blocks >= 10000 ||
    offset != self.cursor - self.start ||
    !size.is_finite() ||
    size < 0.0 ||
    size.floor() != size ||
    size > self.size - self.cursor {
    return None
  }
  match kind {
    "file" => ()
    "f64" => {
      if self.vectors >= 30 || size > 16777216.0 || size.to_int() % 8 != 0 {
        return None
      }
      if checksum is Some(sum) &&
        (
          !sum.is_finite() ||
          sum.floor() != sum ||
          sum < 0.0 ||
          sum > 4294967295.0
        ) {
        return None
      }
      self.vectors += 1
    }
    _ => return None
  }
  let previous = self.cursor
  self.blocks += 1
  self.cursor += size
  Some(previous)
}

///|
/// The project checksum detects accidental changes to Float64 payloads.
/// Reduce at the same block boundary as the legacy zlib loader.
pub fn project_checksum(bytes : Bytes) -> UInt32 {
  let mut a = 1U
  let mut b = 0U
  let mut i = 0
  while i < bytes.length() {
    let stop = i + Int32::min(5552, bytes.length() - i)
    while i < stop {
      a += bytes[i].to_uint()
      b += a
      i += 1
    }
    a = a % 65521U
    b = b % 65521U
  }
  b * 65536U + a
}

///|
/// Compact demo references must preserve every value including signed
/// zero. Edited data that shares a demo name is saved as a normal block.
pub fn same_samples(a : FixedArray[Double], b : FixedArray[Double]) -> Bool {
  if a.length() != b.length() {
    return false
  }
  for i in 0..<a.length() {
    if a[i] != b[i] || (a[i] == 0.0 && 1.0 / a[i] != 1.0 / b[i]) {
      return false
    }
  }
  true
}

///|
/// Decode a number from a JSON descriptor without narrowing it first.
/// Large values must not wrap around to a valid 32-bit block or demo ID.
fn stored_index(value : Double, count : Int32) -> Int32? {
  if !value.is_finite() ||
    value.floor() != value ||
    value < 0.0 ||
    value >= count.to_double() {
    return None
  }
  Some(value.to_int())
}

///|
pub fn Manifest::reference(self : Manifest, value : Double) -> Int32? {
  if !self.modern {
    return None
  }
  stored_index(value, self.blocks)
}

///|
pub fn Manifest::demo(
  self : Manifest,
  value : Double,
  available : Int32,
) -> Int32? {
  if !self.modern {
    return None
  }
  stored_index(value, available)
}

///|
pub fn valid_trace(data : FixedArray[Double], ordered : Bool) -> Bool {
  for i in 0..<data.length() {
    if !data[i].is_finite() || (ordered && i > 0 && data[i] <= data[i - 1]) {
      return false
    }
  }
  true
}
