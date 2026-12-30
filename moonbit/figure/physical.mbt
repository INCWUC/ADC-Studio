///|
pub(all) struct RasterSize {
  width : Int32
  height : Int32
}

///|
/// Dimensions are physical millimeters. Reject sizes outside the
/// editor's practical range before the browser allocates a bitmap.
pub fn raster_size(width : Double, height : Double, dpi : Int32) -> RasterSize? {
  if !width.is_finite() ||
    !height.is_finite() ||
    width <= 0.0 ||
    height <= 0.0 ||
    dpi < 1 ||
    dpi > 9600 {
    return None
  }
  let x = (width * dpi.to_double() / 25.4 + 0.5).floor()
  let y = (height * dpi.to_double() / 25.4 + 0.5).floor()
  if x < 1.0 || y < 1.0 || x > 32767.0 || y > 32767.0 {
    return None
  }
  Some({ width: x.to_int(), height: y.to_int(), })
}

///|
pub(all) struct PngPart {
  start : Int32
  end : Int32
}

///|
pub(all) struct PngDensity {
  header : Bytes
  parts : FixedArray[PngPart]
}

///|
fn png_header(dpi : Int32) -> Bytes {
  let scale = (dpi.to_double() / 0.0254 + 0.5).floor().to_uint()
  let b = @buffer.Buffer(capacity=21)
  b.write_int_be(9)
  b.write_bytesview(b"pHYs"[:])
  b.write_uint_be(scale)
  b.write_uint_be(scale)
  b.write_byte(1)
  let mut check = 0xffffffffU
  for byte in b.view()[4:17] {
    check = check ^ byte.to_uint()
    for _ in 0..<8 {
      check = (check >> 1) ^ (if (check & 1U) == 1U { 0xedb88320U } else { 0U })
    }
  }
  b.write_uint_be(check ^ 0xffffffffU)
  b.to_bytes()
}

///|
fn png_uint(data : Bytes, pos : Int32) -> UInt32 {
  (data[pos].to_uint() << 24) |
  (data[pos + 1].to_uint() << 16) |
  (data[pos + 2].to_uint() << 8) |
  data[pos + 3].to_uint()
}

///|
/// Byte ranges in the original PNG, excluding any old pHYs chunks.
/// This is a metadata edit of browser canvas output. The caller can
/// stitch together Blob slices and insert header after the first part
/// without allocating or decoding another copy of the compressed data.
pub fn png_density(data : Bytes, dpi : Int32) -> PngDensity? {
  if dpi < 1 ||
    dpi > 9600 ||
    data.length() < 45 ||
    !data.has_prefix(b"\x89PNG\r\n\x1a\n"[:]) {
    return None
  }
  if png_uint(data, 8) != 13U || png_uint(data, 12) != 0x49484452U {
    return None
  }
  let parts : Array[PngPart] = [{ start: 0, end: 33, }]
  let mut k = 33
  let mut start = k
  let mut pixels = false
  while k <= data.length() - 12 {
    let length = png_uint(data, k)
    if length > (data.length() - k - 12).reinterpret_as_uint() {
      return None
    }
    let end = k + 12 + length.reinterpret_as_int()
    match png_uint(data, k + 4) {
      0x49484452U => return None
      0x70485973U => {
        if k > start {
          parts.push({ start, end: k, })
        }
        start = end
      }
      0x49444154U => pixels = true
      0x49454e44U => {
        if !pixels || length != 0U || end != data.length() {
          return None
        }
        parts.push({ start, end, })
        return Some({
          header: png_header(dpi),
          parts: FixedArray::from_array(parts[:]),
        })
      }
      _ => ()
    }
    k = end
  }
  None
}
