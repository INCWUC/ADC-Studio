///|
test "dB, saturation and exact unsigned boundaries" {
  assert_eq(@dsp.power_db(0.0), -300.0)
  assert_eq(@dsp.power_db(0.01), -20.0)
  assert_eq(@dsp.amplitude(-20.0), 0.1)
  assert_eq(@dsp.offset_code(-1.0, 12), 0.0)
  assert_eq(@dsp.offset_code(0.0, 12), 2048.0)
  assert_eq(@dsp.offset_code(1.1, 32), 4294967295.0)
  assert_eq(@dsp.offset_code(-1.1, 32), 0.0)
  assert_eq(@dsp.offset_code(0.25, 2), 2.0)
}
