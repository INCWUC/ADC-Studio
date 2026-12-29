///|
test "compare all complex bins against a direct DFT, including plan reuse" {
  for n in [1, 2, 3, 4, 7, 9, 13, 15, 16, 30, 31, 32, 63, 101] {
    let plan = @dsp.FftPlan::new(n).unwrap()
    for pass in 0..<2 {
      let re = @dsp.zeroes(n)
      let im = @dsp.zeroes(n)
      for i in 0..<n {
        re[i] = (i % 7 - 3 + pass).to_double() / 7.0
        im[i] = (i % 5 - 2 - pass).to_double() / 3.0
      }
      assert_true(plan.forward(re, im))
      for k in 0..<n {
        let mut x = 0.0
        let mut y = 0.0
        for i in 0..<n {
          let phase = -2.0 * @math.PI * (i * k).to_double() / n.to_double()
          let a = (i % 7 - 3 + pass).to_double() / 7.0
          let b = (i % 5 - 2 - pass).to_double() / 3.0
          x = x + a * @math.cos(phase) - b * @math.sin(phase)
          y = y + b * @math.cos(phase) + a * @math.sin(phase)
        }
        assert_true((re[k] - x).abs() < 1.0e-10)
        assert_true((im[k] - y).abs() < 1.0e-10)
      }
    }
  }
}

///|
test "shape errors are non-destructive" {
  assert_true(@dsp.FftPlan::new(0) is None)
  assert_true(@dsp.FftPlan::new(1048577) is None)
  let plan = @dsp.FftPlan::new(5).unwrap()
  let re = FixedArray::make(5, 1.0)
  assert_false(plan.forward(re, re))
  assert_false(plan.forward(re, @dsp.zeroes(4)))
  assert_eq(re[0], 1.0)
}
