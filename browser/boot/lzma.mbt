///|
/// Decoder for the build's fixed LZMA1 profile (lc=3, lp=0, pb=2).
/// See the LZMA SDK format specification and LZMA-JS 2.3.2 by Nathan
/// Rugg (MIT, notice in third_party/lzma). The runtime only accepts
/// the local application bundle. There is no user-file decompression API.
///
/// The caller owns one pre-sized byte array, which is also the sliding
/// dictionary. Probability trees are disjoint slices of a single table.
priv struct Reader {
  data : Bytes
  mut cursor : Int32
  mut range : UInt32
  mut code : UInt32
  mut truncated : Bool
  probabilities : FixedArray[UInt32]
}

///|
const REPEAT = 48

///|
const FIRST = 60

///|
const SECOND = 72

///|
const THIRD = 84

///|
const SHORT = 96

///|
const LENGTH = 144

///|
const REPEAT_LENGTH = 466

///|
const SLOT = 788

///|
const DISTANCE = 1044

///|
const ALIGN = 1158

///|
const LITERAL = 1174

///|
fn Reader::normalize(r : Reader) -> Unit {
  if r.range >= 0x01000000U {
    return
  }
  if r.cursor >= r.data.length() {
    r.truncated = true
    return
  }
  r.range = r.range << 8
  r.code = (r.code << 8) | r.data[r.cursor].to_uint()
  r.cursor += 1
}

///|
fn Reader::bit(r : Reader, i : Int32) -> Int32 {
  let p = r.probabilities[i]
  let cut = (r.range >> 11) * p
  if r.code < cut {
    r.range = cut
    r.probabilities[i] = p + ((2048U - p) >> 5)
    r.normalize()
    0
  } else {
    r.code -= cut
    r.range -= cut
    r.probabilities[i] = p - (p >> 5)
    r.normalize()
    1
  }
}

///|
fn Reader::tree(r : Reader, base : Int32, bits : Int32) -> Int32 {
  let mut node = 1
  for _ in 0..<bits {
    node = 2 * node + r.bit(base + node)
  }
  node - (1 << bits)
}

///|
fn Reader::reverse_tree(r : Reader, base : Int32, bits : Int32) -> Int32 {
  let mut node = 1
  let mut value = 0
  for i in 0..<bits {
    let next = r.bit(base + node)
    node = 2 * node + next
    value = value | (next << i)
  }
  value
}

///|
fn Reader::length(r : Reader, base : Int32, pos : Int32) -> Int32 {
  if r.bit(base) == 0 {
    2 + r.tree(base + 2 + pos * 8, 3)
  } else if r.bit(base + 1) == 0 {
    10 + r.tree(base + 34 + pos * 8, 3)
  } else {
    18 + r.tree(base + 66, 8)
  }
}

///|
/// Distances are one-based at the copy site. Slots above 41 can only
/// refer outside the permitted 2 MiB history, or to an early end marker.
fn Reader::distance(r : Reader, n : Int32) -> Int32 {
  let slot = r.tree(SLOT + 64 * Int32::min(n - 2, 3), 6)
  if slot < 4 {
    return slot + 1
  }
  if slot >= 42 {
    return 0
  }
  let bits = slot / 2 - 1
  let base = (2 + (slot & 1)) << bits
  if slot < 14 {
    return base + 1 + r.reverse_tree(DISTANCE + base - slot - 1, bits)
  }
  let mut direct = 0
  for _ in 0..<(bits - 4) {
    r.range = r.range >> 1
    direct = direct << 1
    if r.code >= r.range {
      r.code -= r.range
      direct += 1
    }
    r.normalize()
  }
  base + 1 + (direct << 4) + r.reverse_tree(ALIGN, 4)
}

///|
fn Reader::literal(
  r : Reader,
  out : FixedArray[Byte],
  at : Int32,
  state : Int32,
  dist : Int32,
) -> Byte {
  let history = if at == 0 { 0 } else { out[at - 1].to_int() >> 5 }
  let base = LITERAL + 768 * history
  let mut node = 1
  if state >= 7 {
    let prior = out[at - dist].to_int()
    for i in 0..<8 {
      let predicted = (prior >> (7 - i)) & 1
      let next = r.bit(base + (predicted + 1) * 256 + node)
      node = 2 * node + next
      if next != predicted {
        break
      }
    }
  }
  while node < 256 {
    node = 2 * node + r.bit(base + node)
  }
  (node - 256).to_byte()
}

///|
#export_name("inflateBundle")
pub fn inflate(data : Bytes, out : FixedArray[Byte]) -> Bool {
  guard data[:]
    is [0x5d, u32le(dict), u32le(size), 0, 0, 0, 0, 0, u32be(code), ..] else {
    return false
  }
  if dict < 4096U ||
    dict > 2097152U ||
    size > 8388608U ||
    size.reinterpret_as_int() != out.length() {
    return false
  }
  let r : Reader = {
    data,
    cursor: 18,
    range: 0xffffffffU,
    code,
    truncated: false,
    probabilities: FixedArray::make(LITERAL + 768 * 8, 1024U),
  }
  let mut state = 0
  let mut at = 0
  let distances = [1, 1, 1, 1]
  while at < out.length() {
    if r.truncated {
      return false
    }
    let pos = at & 3
    let context = state * 4 + pos
    if r.bit(context) == 0 {
      if state >= 7 && distances[0] > at {
        return false
      }
      out[at] = r.literal(out, at, state, distances[0])
      state = if state < 4 {
        0
      } else if state < 10 {
        state - 3
      } else {
        state - 6
      }
      at += 1
      continue
    }
    let mut length = 1
    if r.bit(REPEAT + state) == 0 {
      length = r.length(LENGTH, pos)
      let distance = r.distance(length)
      distances[3] = distances[2]
      distances[2] = distances[1]
      distances[1] = distances[0]
      distances[0] = distance
      state = if state < 7 { 7 } else { 10 }
    } else {
      let slot = if r.bit(FIRST + state) == 0 {
        0
      } else if r.bit(SECOND + state) == 0 {
        1
      } else if r.bit(THIRD + state) == 0 {
        2
      } else {
        3
      }
      if slot == 0 && r.bit(SHORT + context) == 0 {
        state = if state < 7 { 9 } else { 11 }
      } else {
        let distance = distances[slot]
        for j = slot; j > 0; j = j - 1 {
          distances[j] = distances[j - 1]
        }
        distances[0] = distance
        length = r.length(REPEAT_LENGTH, pos)
        state = if state < 7 { 8 } else { 11 }
      }
    }
    let d = distances[0]
    if d < 1 ||
      d > at ||
      d > dict.reinterpret_as_int() ||
      length > out.length() - at {
      return false
    }
    for _ in 0..<length {
      out[at] = out[at - d]
      at += 1
    }
  }
  !r.truncated
}
