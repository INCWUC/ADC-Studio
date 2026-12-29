///|
test "root edits preserve order, conjugacy and the previous snapshot" {
  let r = @shaping.preset(3).unwrap()
  let edit = fn(v : Double) { v }
  let a = r.edit_root(1, 1.5, -0.23, edit)
  assert_true(a.valid())
  assert_eq(a.zeros[0].re, 1.26)
  assert_eq(a.zeros[0].im, 0.23)
  assert_eq(r.zeros[0].re, 1.0)
  let b = a.edit_root(0, 0.95, 0, edit).edit_root(5, 1.0, 0.9, edit)
  assert_eq(b.zeros[1].im, 0.0)
  assert_eq(b.zeros[1].re, 0.95)
  assert_eq(b.poles[2].im, 0.0)
  assert_eq(b.max_radius(), 1.0)
  let c = b.edit_root(1, 0.62, 0.0, edit).edit_root(-1, 0.0, 0.1, edit)
  assert_eq(c.zeros[0].re, 0.95)
  assert_eq(c.zeros[1].re, 0.62)
}

///|
test "pole search keeps the zeros, respects the sampled peak and detects infeasible constraints" {
  for i in 1..<=3 {
    let r = @shaping.preset(i).unwrap()
    let optimal = r.search_poles(16, 8, 2.0).unwrap()
    let checked = @shaping.response(optimal.zeros, optimal.poles, 16.0, 8)
    assert_true(optimal.valid())
    assert_true(optimal.max_radius() <= 0.96)
    assert_true(checked.peak <= 2.000001)
    assert_eq(optimal.zeros[0].re, 1.0)
    if i == 3 {
      assert_eq(optimal.poles[2].re, 0.2)
    }
    assert_true(r.search_poles(16, 8, 0.25) is None)
    assert_true(r.search_poles(0, 8, 2.0) is None)
  }
}

///|
test "log plot agrees with linear response at Nyquist and white noise is normalized per FFT bin" {
  let r = @shaping.preset(2).unwrap()
  let resp = @shaping.response(r.zeros, r.poles, 16.0, 8)
  let mag = r.log_response(true)
  let phase = r.log_response(false)
  assert_true((mag[2048] - resp.mag[4096]).abs() < 1.0e-10)
  assert_true((phase[2048] - resp.phase[4096]).abs() < 1.0e-10)
  let db = r.noise_bins(16384, 8)
  assert_eq(db.length(), 8193)
  let delta = r.noise_bins(8192, 8)[64] - db[128]
  assert_true((delta - 3.010299956639812).abs() < 1.0e-10)
  assert_eq(r.noise_bins(1, 8).length(), 0)
  assert_eq(r.noise_bins(1048577, 8).length(), 0)
}
