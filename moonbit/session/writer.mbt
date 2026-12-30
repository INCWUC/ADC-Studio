///|
/// File handles and sample arrays have independent integer identity keys
/// supplied by the host. Payload indices count only physical data blocks.
pub struct Writer {
  slots : Map[Int32, Int32]
  demos : Map[Int32, Int32]
  mut cursor : Double
  mut vectors : Int32
}

///|
pub fn Writer::new() -> Writer {
  { slots: Map([]), demos: Map([]), cursor: 0.0, vectors: 0, }
}

///|
pub fn Writer::demo(self : Writer, identity : Int32, example : Int32) -> Unit {
  if identity >= 0 && example >= 0 {
    self.demos[identity] = example
  }
}

///|
pub(all) struct BlockPlan {
  kind : String
  index : Int32
  offset : Double
}

///|
/// Reject descriptors that the reader could not reconstruct, without
/// advancing the cursor. References and compact examples occupy no bytes.
pub fn Writer::reserve(
  self : Writer,
  identity : Int32,
  kind : String,
  size : Double,
) -> BlockPlan? {
  if identity < 0 ||
    !(kind is ("file" | "f64")) ||
    !size.is_finite() ||
    size < 0.0 ||
    size.floor() != size {
    return None
  }
  if self.slots.get(identity) is Some(index) {
    return Some({ kind: "ref", index, offset: 0.0, })
  }
  if kind == "f64" && self.demos.get(identity) is Some(index) {
    return Some({ kind: "demo1", index, offset: 0.0, })
  }
  if self.slots.length() >= 10000 || size > 9007199254740991.0 - self.cursor {
    return None
  }
  if kind == "f64" {
    if self.vectors >= 30 || size > 16777216.0 || size.to_int() % 8 != 0 {
      return None
    }
    self.vectors += 1
  }
  let index = self.slots.length()
  let offset = self.cursor
  self.slots[identity] = index
  self.cursor += size
  Some({ kind, index, offset, })
}

///|
pub fn Writer::payload_bytes(self : Writer) -> Double {
  self.cursor
}

///|
/// Existing ADCP06 files prefix the UTF-8 JSON byte count as uint32 LE.
pub fn Writer::header(self : Writer, n : Int32) -> Bytes? {
  if n <= 0 ||
    n > 8388608 ||
    self.cursor > 9007199254740991.0 - 12.0 - n.to_double() {
    return None
  }
  Some(
    b"ADCP06\r\n" + Bytes::makei(4, fn(i) { ((n >> (8 * i)) & 255).to_byte() }),
  )
}
