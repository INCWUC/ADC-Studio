///|
#export_name("scanPoints")
pub fn scan_points(
  p : @shaping.LoopConfig,
  mode : String,
) -> FixedArray[@shaping.ScanPoint] {
  @shaping.scan_points(p, mode, @format.decimal)
}

///|
#export_name("scanBaseline")
pub fn scan_baseline(
  p : @shaping.LoopConfig,
  kind : String,
) -> @shaping.LoopConfig? {
  @shaping.baseline(p, kind)
}

///|
#export_name("arrayConfig")
pub fn array_config(p : @shaping.LoopConfig, c : @sar.Config) -> @sar.Config {
  @shaping.array_config(p, c)
}

///|
#export_name("withWeights")
pub fn with_weights(bits : Int32, weights : FixedArray[Double]) -> @sar.Config {
  @sar.default_config().with_weights(bits, weights)
}

///|
extern "js" fn trial_failure(message : String) -> @shaping.TrialResult =
  #| message => {throw Error(message)}

///|
#export_name("measureLoop")
pub fn measure_loop(
  p : @shaping.LoopConfig,
  c : @sar.Config,
) -> @shaping.TrialResult {
  @shaping.measure_point(p, c) catch {
    @shaping.Limit(msg) => trial_failure(msg)
  }
}

///|
#export_name("loopIssue")
pub fn loop_issue(p : Field) -> String {
  loop_problem(expand_loop(p))
}

///|
#export_name("validRoots")
pub fn valid_roots(d : @shaping.Design) -> Bool {
  valid_root_fields(fields_of(d))
}
