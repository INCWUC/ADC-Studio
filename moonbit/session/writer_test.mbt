///|
test "binary project header and physical offsets agree with the existing reader" {
  let w = @session.Writer::new()
  w.demo(51, 2)
  let sample = w.reserve(51, "f64", 256).unwrap()
  assert_eq(sample.kind, "demo1")
  assert_eq(sample.index, 2)
  let file = w.reserve(2, "file", 4096).unwrap()
  assert_eq(file.offset, 0.0)
  assert_eq(file.index, 0)
  assert_true(w.reserve(7, "f64", 7) is None)
  let wave = w.reserve(3, "f64", 512).unwrap()
  assert_eq(wave.index, 1)
  assert_eq(wave.offset, 4096.0)
  let again = w.reserve(3, "f64", 512).unwrap()
  assert_eq(again.kind, "ref")
  assert_eq(again.index, 1)
  let header = w.header(260).unwrap()
  let m = @session.Manifest::open(header, 272.0 + w.payload_bytes()).unwrap()
  assert_eq(m.begin(), 272.0)
  assert_eq(m.take("file", file.offset, 4096, None).unwrap(), 272.0)
  assert_eq(m.take("f64", wave.offset, 512, None).unwrap(), 4368.0)
  assert_true(m.can_reference(again.index))
  assert_true(m.complete())
}

///|
test "writer does not silently wrap offsets at two gigabytes" {
  let w = @session.Writer::new()
  assert_true(w.reserve(7, "f64", 16777224) is None)
  assert_true(w.reserve(8, "file", 3000000000.0) is Some(_))
  assert_eq(w.reserve(9, "f64", 1024).unwrap().offset, 3000000000.0)
  assert_true(w.header(8388608) is Some(_))
  assert_true(w.header(8388609) is None)
  assert_true(w.header(0) is None)
  assert_true(w.reserve(1, "file", 9007199254740991.0) is None)
  assert_eq(w.payload_bytes(), 3000001024.0)
}
