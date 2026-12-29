///|
#export_name("loopBin")
pub fn loop_bin(p : @shaping.LoopConfig) -> Int32 {
  @shaping.loop_bin(p)
}

///|
#export_name("loopPower")
pub fn loop_power(
  num : FixedArray[Double],
  den : FixedArray[Double],
  f : Double,
) -> Double {
  @shaping.loop_power(num, den, f)
}

///|
#export_name("loopTransfer")
pub fn loop_transfer(p : @shaping.LoopConfig) -> @shaping.Transfer {
  @shaping.transfer(p)
}

///|
#export_name("loopTheory")
pub fn theory(
  p : @shaping.LoopConfig,
  bits : Int32,
  enbw : Double,
) -> @shaping.Theory? {
  @shaping.theory(p, bits, enbw)
}

///|
#export_name("ktc")
pub fn thermal_noise(p : @shaping.LoopConfig, a : @sar.Network) -> Double {
  @shaping.thermal_noise(p, a)
}

///|
#export_name("replay")
pub fn replay(
  p : @shaping.LoopConfig,
  a : @sar.Network,
  index : Int32,
  input : Double,
) -> FixedArray[@sar.Step] {
  @shaping.replay(p, a, index, input)
}

///|
#export_name("loopDefaults")
pub fn loop_defaults() -> @shaping.LoopConfig {
  @shaping.defaults()
}

///|
extern "js" fn invalid_loop(message : String) -> @shaping.LoopRun =
  #| (message) => {throw new Error(message)}

///|
#export_name("simulateLoop")
pub fn simulate_loop(
  p : @shaping.LoopConfig,
  a : @sar.Network,
) -> @shaping.LoopRun {
  @shaping.run_loop(p, a) catch {
    @shaping.Limit(msg) => invalid_loop(msg)
  }
}

///|
#export_name("ntfExperiment")
pub fn ntf_experiment(
  design : @shaping.Design,
  bits : Int32,
  osr : Int32,
  level : Double,
) -> @shaping.LoopConfig? {
  design.experiment(bits, osr, level)
}
