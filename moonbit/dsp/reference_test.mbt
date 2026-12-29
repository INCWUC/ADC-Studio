///|
test "reference SNDR requires a complete in-band fundamental" {
  let power : FixedArray[Double] = [0, 1, 1, 10, 80, 10, 1, 1, 1]
  let value = @dsp.reference_sndr(power, 1, 7, 4, 0, 1, true)
  assert_true((value - 10.0 * @math.log10(25.0)).abs() < 1.0e-12)
  assert_true(@dsp.reference_sndr(power, 1, 4, 4, 0, 1, true).is_nan())
  assert_true(@dsp.reference_sndr(power, 1, 7, 4, 0, 1, false).is_nan())
  assert_true(@dsp.reference_sndr(power, 1, 10, 4, 0, 1, true).is_nan())
  assert_eq(@dsp.spacing_error([0, 0.25, 0.5], 0, 3, 4), 0.0)
  assert_true(@dsp.spacing_error([0, 0.25, 0.51], 0, 3, 4) > 0.005)
  assert_false(@dsp.spacing_error([0, 0.25], 0, 3, 4).is_finite())
}
