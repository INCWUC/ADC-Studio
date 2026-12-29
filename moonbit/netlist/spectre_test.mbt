///|
test "bridge connects to the lower plate, dummy and parasitic follow it" {
  let a = @design.capacitor_array(8, 2.0, 0.0, 1.0, "split", 11, "", 0.0).unwrap()
  let net = @netlist.cdac(a, 1.0, fn(v, _) { v.to_string() }, fn(v) {
    v.to_string()
  })
  assert_true(net.net.contains("Cbridge (top lo)"))
  assert_true(net.net.contains("Cd (lo vss)"))
  assert_true(net.net.contains("Cpl (lo vss)"))
  assert_eq(net.parts[0].node, "lo")
  assert_eq(net.parts[7].node, "top")
}

///|
test "differential output and seed" {
  let config = {
    ..@sar.default_config(),
    sections: 2,
    top: 1.0,
    bridgePar: 1.0,
  }
  let a = @sar.build(config, config.seed).unwrap()
  let text = @netlist.differential(a, fn(v, _) { v.to_string() })
  assert_true(text.contains("subckt sar_cdac (tp tn p1 n1"))
  assert_true(text.contains("Cpbr0 (tp px1)"))
  assert_true(text.contains("Cnbr0 (tn nx1)"))
  assert_true(text.has_suffix("ends sar_cdac"))
}
