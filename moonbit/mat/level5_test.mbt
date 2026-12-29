///|
/// A level-5 signed-byte row vector with a one-character compact name tag.
fn vector() -> Bytes {
  Bytes::makei(248, fn(i) {
    match i {
      125 => 1
      152 => 5
      126 => 73
      127 => 77
      128 => 14
      132 => 112
      136 => 6
      140 => 8
      144 => 8
      156 => 8
      160 => 1
      164 => 64
      168 | 170 | 176 => 1
      172 => 120
      180 => 64
      _ => if i >= 184 { (i - 216).to_byte() } else { 0 }
    }
  })
}

///|
test "compact tag, signed int8 and row-vector orientation" {
  let cols = @mat.read_mat(vector())
  assert_eq(cols.length(), 1)
  assert_eq(cols[0].name, "x")
  assert_eq(cols[0].v[0], -32.0)
  assert_eq(cols[0].v[63], 31.0)
}

///|
test "short buffers and invalid parent lengths are rejected" {
  let original = vector()
  for
    b in [
      b"",
      original[:247].to_owned(),
      Bytes::makei(248, fn(i) {
        if i >= 132 && i < 136 {
          255
        } else {
          original[i]
        }
      }),
    ] {
    let caught = try {
      ignore(@mat.read_mat(b))
      false
    } catch {
      @mat.Invalid(_) => true
    }
    assert_true(caught)
  }
}
