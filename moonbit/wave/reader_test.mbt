///|
test "spectre engineering suffixes, digital codes and UTF-16 headings" {
  let w = @wave.parse(
    "\uFEFFtime_ns,\"v(\"\"a,b\"\") (mV)\",dout\n0,250,8'h2a\n100ns,12.5mV,8'b101_01010\n200ns,3D-1V,X\n",
    "auto",
  )
  assert_eq(w.format, "spectre")
  assert_eq(w.cols[0].scale, 1.0e-9)
  assert_true((w.cols[0].v[1] - 100.0).abs() < 1.0e-12)
  assert_true((w.cols[1].v[1] - 0.0125).abs() < 1.0e-14)
  assert_true((w.cols[1].v[2] - 0.3).abs() < 1.0e-14)
  assert_eq(w.cols[2].v[0], 42.0)
  assert_eq(w.cols[2].v[1], 170.0)
  assert_true(w.cols[2].v[2].is_nan())
}

///|
test "ViVA axis role is independent of the name" {
  let data = @wave.parse(
    "\"/P X\",\"/P Y\",\"/N X\",\"/N Y\"\n0,0.7,0,0.5\n1,0.6,1,0.6", "auto",
  )
  assert_eq(data.format, "viva")
  assert_eq(data.cols[3].clock, 2)
  assert_eq(data.cols[1].name, "/P")
  assert_eq(data.cols[3].name, "/N")
  let shared = @wave.parse("X (µs),a Y,b Y\r0,1,2\r1,2,3", "auto")
  assert_eq(shared.cols[0].scale, 0.000001)
  assert_eq(shared.cols[2].clock, 0)
}

///|
test "ragged VCSV and per-pair lengths" {
  let data = @wave.parse(
    ";Version, 1, 0\n;clk;out\n;X, Y;X, Y\n;Re, Logic;Re, Re\n;time, Logic;time, V\n;ns, yunit;ns, V\n0,1,0,0.1\n1,0,1,0.2\n2,1,,",
    "auto",
  )
  assert_eq(data.format, "vcsv")
  assert_eq(data.cols[1].v.length(), 3)
  assert_eq(data.cols[3].v.length(), 2)
  assert_eq(data.notices.length(), 1)
}

///|
test "malformed rows, non-transient sweep and unbalanced quotes" {
  assert_true(@wave.split_fields("\"unterminated", ",") is Err(_))
  let bad = try {
    ignore(@wave.parse("time,out\n0,1\n2", "auto"))
    false
  } catch {
    @wave.Invalid(_) => true
  }
  assert_true(bad)
  let sweep = try {
    ignore(@wave.parse("frequency (Hz),gain\n2,4\n3,5", "auto"))
    false
  } catch {
    @wave.Invalid(_) => true
  }
  assert_true(sweep)
}
