///|
test "complete PVT tokens, decimal and millivolt units, signed temperature" {
  let a = @bench.corner("ADC_FF_1P80V_-40°C_MC_0007.csv")
  assert_eq(a.process, "FF")
  assert_eq(a.vdd.unwrap(), 1.8)
  assert_eq(a.temp.unwrap(), -40.0)
  assert_eq(a.run.unwrap(), "0007")
  let b = @bench.corner("OFFSET_tt_1800mv_+12p5c_seed=108.vcsv")
  assert_eq(b.process, "TT")
  assert_eq(b.vdd.unwrap(), 1.8)
  assert_eq(b.temp.unwrap(), 12.5)
  assert_eq(b.run.unwrap(), "108")
  assert_true(@bench.corner("OFFSET_TT1_mc24x.csv").run is None)
  assert_eq(@bench.corner("OFFSET_TT1_mc24x.csv").process, "")
}

///|
test "map channels by exact name and reject duplicates" {
  let a : @bench.ChannelRef = { name: "EOC", axis: 2, }
  let b : @bench.ChannelRef = { name: "DOUT", axis: 2, }
  let x : @bench.ChannelRef = { name: "time", axis: -1, }
  let p = @bench.remap([a, b, x], ["DOUT"], true, "EOC", 0, "time")
  assert_eq(p.clock, 0)
  assert_eq(p.ids[0], 1)
  assert_eq(p.time, 2)
  let fail = try {
    ignore(@bench.remap([a, b, b, x], ["DOUT"], true, "EOC", 0, "time"))
    false
  } catch {
    @bench.Missing(_) => true
  }
  assert_true(fail)
}
