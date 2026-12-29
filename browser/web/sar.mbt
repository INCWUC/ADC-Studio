///|
#export_name("presetWeights")
pub fn weights(bits : Int32, extra : Int32) -> FixedArray[Double] {
  @sar.weights(bits, extra)
}

///|
#export_name("defaultSar")
pub fn defaults() -> @sar.Config {
  @sar.default_config()
}

///|
#export_name("buildSar")
pub fn build(c : @sar.Config, seed : Int32) -> @sar.Network? {
  @sar.build(c, seed)
}

///|
#export_name("quantize")
pub fn quantize(value : Double, levels : Int32) -> Int32 {
  @sar.quantize(value, levels)
}

///|
#export_name("convertSar")
pub fn convert(
  a : @sar.Network,
  x : Double,
  keep : Bool,
  log : (@sar.Step) -> Unit,
  noisy : Bool,
  noise : () -> Double,
) -> @sar.Conversion {
  @sar.convert(
    a,
    x,
    if keep {
      Some(log)
    } else {
      None
    },
    if noisy {
      Some(noise)
    } else {
      None
    },
  )
}

///|
#export_name("reconstruct")
pub fn reconstruct(mask : Int32, c : @sar.Coefficients) -> Double {
  @sar.reconstruct(mask, c)
}

///|
#export_name("transferSar")
pub fn transfer(a : @sar.Network, c : @sar.Coefficients) -> @sar.Transfer? {
  @sar.transfer(a, c)
}

///|
#export_name("redundancy")
pub fn redundancy(a : @sar.Network) -> @sar.Redundancy {
  @sar.redundancy(a)
}

///|
#export_name("yieldRow")
pub fn yield_row(c : @sar.Config, index : Int32) -> @sar.Trial? {
  @sar.yield_trial(c, index)
}

///|
#export_name("sarStream")
pub fn stream(a : @sar.Network, n : Int32) -> @sar.Stream? {
  @sar.sine_record(a, n)
}
