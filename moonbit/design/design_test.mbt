///|
test "coherent ADC fixtures and FoM convention" {
  let p = @design.coherent(10000000.0, 1024, 810000.0).unwrap()
  assert_eq(p.m, 83)
  assert_eq(p.fin, 810546.875)
  assert_true(@design.coherent(0.0, 1024, 30.0) is None)
  let f = @design.fom(74.0, 1.0e6, 0.001)
  assert_true((f.walden - 122.0703125).abs() < 1.0e-9)
  assert_true((f.schreier - 164.0).abs() < 1.0e-10)
}

///|
test "ideal CDAC step and centroid symmetry" {
  for t in ["binary", "split", "thermo"] {
    let a = @design.capacitor_array(8, 1.0, 0.0, 0.0, t, 1, "", 0.0).unwrap()
    for v in a.dnl {
      assert_true(v.abs() < 1.0e-10)
    }
  }
  let g = @design.centroid(7).unwrap()
  for i in 0..<g.grid.length() {
    assert_eq(g.grid[i], g.grid[g.grid.length() - 1 - i])
  }
}

///|
test "Walden grows linearly with power and Schreier falls by 10 dB per decade" {
  let s = @design.fom_sweep(78, 1.0e5, 85.0e-6, true)
  let w = @design.fom_sweep(78, 1.0e5, 85.0e-6, false)
  assert_eq(s.length(), 241)
  assert_eq(w[120], @design.fom(78, 1.0e5, 85.0e-6).walden)
  assert_true((w[240] / w[0] - 100.0).abs() < 1.0e-10)
  assert_true((s[0] - s[120] - 10.0).abs() < 1.0e-12)
  assert_true((s[120] - s[240] - 10.0).abs() < 1.0e-12)
  assert_eq(@design.fom_sweep(78, 0, 1, true).length(), 0)
  assert_eq(@design.fom_sweep(78, 1, -1, false).length(), 0)
}
