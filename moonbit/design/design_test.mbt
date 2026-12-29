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
