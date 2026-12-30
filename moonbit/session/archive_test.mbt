///|
test "validate offsets and only allow backward references in ADCP06" {
  let head = b"ADCP06\r\n\x10\x00\x00\x00"
  let m = @session.Manifest::open(head, 36.0).unwrap()
  assert_eq(m.begin(), 28.0)
  assert_false(m.can_reference(0))
  assert_true(m.take("f64", 0, 7, None) is None)
  assert_true(m.take("f64", 1, 8, None) is None)
  assert_true(m.take("f64", 0, 8, Some(4294967296.0)) is None)
  assert_true(m.empty())
  assert_eq(m.take("f64", 0, 8, Some(1.0)).unwrap(), 28.0)
  assert_true(m.can_reference(0))
  assert_true(m.complete())
  assert_true(m.take("file", 8, 1, None) is None)
}

///|
test "legacy project with empty file and checksum boundaries" {
  let legacy = b"ADCP04\r\n\x01\x00\x00\x00"
  let m = @session.Manifest::open(legacy, 13.0).unwrap()
  assert_false(m.allows_demos())
  assert_eq(m.take("file", 0, 0, None).unwrap(), 13.0)
  assert_false(m.can_reference(0))
  assert_true(m.complete())
  assert_true(@session.Manifest::open(b"bad", 20.0) is None)
  assert_true(@session.Manifest::open(legacy, 12.0) is None)
  assert_eq(@session.project_checksum(b"Wikipedia"), 0x11E60398U)
  assert_eq(@session.project_checksum(b""), 1U)
  assert_true(@session.valid_trace([0, 1, 2], true))
  assert_false(@session.valid_trace([0, 0, 1], true))
  assert_false(@session.same_samples([-0.0], [0.0]))
}

///|
test "archive indices are bounded before integer conversion" {
  let m = @session.Manifest::open(b"ADCP06\r\n\x01\x00\x00\x00", 21.0).unwrap()
  assert_true(m.reference(0) is None)
  assert_eq(m.demo(3, 4), Some(3))
  assert_true(m.demo(4, 4) is None)
  assert_true(m.empty())
  assert_eq(m.take("f64", 0, 8, Some(0)), Some(13.0))
  assert_eq(m.reference(0), Some(0))
  assert_true(m.reference(1) is None)
  for x in [-1.0, 0.1, 4294967296.0, 9007199254740992.0, 0.0 / 0.0, 1.0 / 0.0] {
    assert_true(m.reference(x) is None)
    assert_true(m.demo(x, 4) is None)
  }
  let old = @session.Manifest::open(b"ADCP04\r\n\x01\x00\x00\x00", 13.0).unwrap()
  assert_true(old.demo(0, 4) is None)
  assert_true(old.reference(0) is None)
}
