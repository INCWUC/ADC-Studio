///|
test "changing validation samples cannot change fitted weights" {
  let config = @sar.default_config()
  let network = @sar.build(config, config.seed).unwrap()
  let training = @sar.records(network, 8192, false).unwrap()
  let a = @sar.records(network, 1024, true).unwrap()
  let b = @sar.records(network, 2048, true).unwrap()
  let first = @sar.evaluate(network, training, a, false).unwrap()
  let second = @sar.evaluate(network, training, b, true).unwrap()
  assert_eq(first.window, "Rectangular")
  assert_eq(second.window, "Hann")
  assert_eq(first.rms, second.rms)
  assert_eq(first.coef.bias, second.coef.bias)
  for i in 0..<network.n {
    assert_eq(first.coef.weights[i], second.coef.weights[i])
  }
  assert_eq(first.raw.length(), 1024)
  assert_eq(second.corrected.length(), 2048)
  assert_true(
    @sar.evaluate(network, training, { ..b, masks: [], }, true) is Err(_),
  )
}
