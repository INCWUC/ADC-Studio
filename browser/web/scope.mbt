///|
#export_name("scopeLower")
pub fn scope_lower(lane : @wave.Lane, t : Double, after : Bool) -> Int32 {
  lane.lower(t, after)
}

///|
#export_name("laneValue")
pub fn lane_value(lane : @wave.Lane, t : Double) -> Double {
  lane.value(t)
}

///|
#export_name("observedMargins")
pub fn observed_margins(
  lanes : FixedArray[@wave.Lane],
  t : Double,
) -> FixedArray[Double] {
  @wave.margins(lanes, t)
}

///|
#export_name("displayIndices")
pub fn display_indices(
  lane : @wave.Lane,
  lo : Double,
  hi : Double,
  w : Double,
) -> FixedArray[Int32] {
  @wave.display_indices(lane, lo, hi, w)
}

///|
extern "js" fn invalid_alignment(message : String) -> FixedArray[@wave.Aligned] =
  #| (message) => {throw new Error(message)}

///|
#export_name("alignTrace")
pub fn align_trace(
  clock : @wave.Lane,
  vp : @wave.Lane,
  vn : @wave.Lane,
  bit : @wave.Lane,
  present : Bool,
  n : Int32,
  skip : Int32,
  fall : Bool,
  threshold : Double,
  ns : Double,
) -> FixedArray[@wave.Aligned] {
  match
    @wave.align(
      clock,
      vp,
      vn,
      if present {
        Some(bit)
      } else {
        None
      },
      n,
      skip,
      fall,
      threshold,
      ns * 1.0e-9,
    ) {
    Ok(rows) => rows
    Err(e) => invalid_alignment(e)
  }
}

///|
#export_name("switching")
pub fn switching(
  a : @sar.Network,
  s : String,
  input : Double,
  record : Bool,
) -> @sar.Switching {
  @sar.switching(a, s, input, record)
}

///|
#export_name("outputValues")
pub fn output_values(
  samples : FixedArray[Double],
  bits : Int32,
) -> FixedArray[Double] {
  @wave.output_values(samples, bits)
}

///|
#export_name("lanePlan")
pub fn lane_plan(
  channels : FixedArray[@wave.LaneMetadata],
  used : FixedArray[Int32],
  mode : String,
  time : Int32,
  clock : Int32,
  edge : Bool,
) -> FixedArray[@wave.LanePlan] {
  @wave.lane_plan(channels, used, mode, time, clock, edge)
}

///|
#export_name("scopeWindow")
pub fn scope_window(
  lane : @wave.Lane,
  start : Int32,
  fs : Double,
  edge : Bool,
) -> @wave.Interval? {
  lane.initial_window(start, fs, edge)
}
