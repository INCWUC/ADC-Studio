///|
test "IEEE physical sizes and invalid resolution" {
  let a = @figure.raster_size(88.9, 60, 300).unwrap()
  assert_eq(a.width, 1050)
  assert_eq(a.height, 709)
  let b = @figure.raster_size(181, 85, 600).unwrap()
  assert_eq(b.width, 4276)
  assert_eq(b.height, 2008)
  assert_true(@figure.raster_size(181, 85, 0) is None)
  assert_true(@figure.raster_size(181, 0.0 / 0.0, 600) is None)
}

///|
test "PNG metadata uses a single meter-based pHYs and preserves unrelated blocks" {
  // Structural test with opaque dummy pixel bytes. CRCs below are for
  // the freshly generated 13-byte type + density fields only.
  let begin = b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR" + Bytes::make(17, 0)
  let end = b"\x00\x00\x00\x01IDAT" +
    Bytes::make(5, 0) +
    b"\x00\x00\x00\x00IEND\xae\x42\x60\x82"
  let img = begin + end
  let annotated = @figure.png_density(img, 300).unwrap()
  assert_eq(
    annotated.header,
    b"\x00\x00\x00\x09pHYs\x00\x00\x2e\x23\x00\x00\x2e\x23\x01\x78\xa5\x3f\x76",
  )
  assert_eq(annotated.parts[0].end, 33)
  let replaced = @figure.png_density(begin + annotated.header + end, 600).unwrap()
  assert_eq(
    replaced.header,
    b"\x00\x00\x00\x09pHYs\x00\x00\x5c\x46\x00\x00\x5c\x46\x01\x14\x94\x43\x41",
  )
  assert_eq(replaced.parts.length(), 2)
  assert_eq(replaced.parts[1].start, 54)
  assert_eq(replaced.parts[1].end, 54 + end.length())
  assert_true(@figure.png_density(begin, 600) is None)
  assert_true(
    @figure.png_density(begin + b"\xff\xff\xff\xff" + end, 600) is None,
  )
  assert_true(@figure.png_density(img, 0) is None)
}
