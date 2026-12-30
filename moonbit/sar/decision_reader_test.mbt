///|
test "SAR decision files reject duplicate names and asynchronous measurements" {
  let c = @sar.default_config()
  let network = @sar.build(c, c.seed).unwrap()
  let bits = FixedArray::makei(64, fn(i) { (i % 2).to_double() })
  let times = FixedArray::makei(64, fn(i) { i.to_double() * 1.0e-6 / c.fs })
  let axis : @sar.DecisionField = {
    name: "time",
    axis: -1,
    values: times,
    scale: 1,
  }
  let fields : FixedArray[@sar.DecisionField] = FixedArray::makei(
    network.n + 2,
    fn(i) {
      if i >= network.n {
        return axis
      }
      {
        name: "/D" + (i + 1).to_string() + " (V)",
        values: bits,
        axis: network.n,
        scale: 1,
      }
    },
  )
  assert_true(@sar.read_decisions(network, fields, false, "valid") is Ok(_))
  assert_true(
    @sar.read_decisions(network, fields, true, "missing-vin") is Err(_),
  )
  let second = fields[1]
  fields[1] = fields[0]
  assert_true(
    @sar.read_decisions(network, fields, false, "duplicate") is Err(_),
  )
  fields[1] = { ..second, axis: network.n + 1, }
  assert_true(@sar.read_decisions(network, fields, false, "separate") is Ok(_))
  let other = times.copy()
  other[12] += 1.0e-12
  fields[network.n + 1] = { ..axis, values: other, }
  assert_true(
    @sar.read_decisions(network, fields, false, "not-aligned") is Err(_),
  )
  fields[network.n] = { ..axis, scale: 1.01, }
  assert_true(
    @sar.read_decisions(network, fields, false, "wrong-rate") is Err(_),
  )
}

///|
test "weight edits, full-width delimiters and isolated coefficient state" {
  let c = @sar.default_config()
  let read = fn(s : String) {
    match s {
      "4" => 4.0
      "2" => 2.0
      "1" => 1.0
      _ => @double.not_a_number
    }
  }
  let result = @sar.parse_weights("4， 2；1,1", read).unwrap()
  assert_eq(result.length(), 4)
  assert_true(@sar.parse_weights("4 NaN", read) is None)
  assert_true(@sar.parse_weights("  ", read) is None)
  let next = c.with_weights(4, result)
  assert_eq(next.issue(), "")
  assert_eq(next.correction.weights[2], 1.0)
  result[2] = 0.0
  assert_eq(next.correction.weights[2], 1.0)
  assert_false(next.valid())
}

///|
test "column imports keep comparison order and distinguish training from validation" {
  let config = @sar.default_config()
  let network = @sar.build(config, config.seed).unwrap()
  let text = StringBuilder()
  for k in 0..<network.n {
    if k > 0 {
      text.write_string(",")
    }
    text.write_string("D" + (network.n - k).to_string())
  }
  for _ in 0..<64 {
    text.write_string("\n")
    for k in 0..<network.n {
      if k > 0 {
        text.write_string(",")
      }
      text.write_string(if k == network.n - 1 { "1" } else { "0" })
    }
  }
  let file = @wave.parse(text.to_string(), "table")
  let validation = network
    .decisions(file.cols, training=false, name="held out")
    .unwrap()
  assert_eq(validation.name, "held out")
  assert_eq(validation.masks.length(), 64)
  assert_eq(validation.masks[0], 1)
  assert_true(network.decisions(file.cols, training=true) is Err(_))
}
