///|
#export_name("sarRecords")
pub fn records(a : @sar.Network, n : Int32, sine : Bool) -> @sar.Records? {
  @sar.records(a, n, sine)
}

///|
extern "js" fn invalid_records(message : String) -> @sar.Records =
  #| (message) => { throw new Error(message) }

///|
#export_name("packDecisions")
pub fn pack(
  a : @sar.Network,
  columns : FixedArray[FixedArray[Double]],
  vin : FixedArray[Double],
  with_input : Bool,
  name : String,
) -> @sar.Records {
  match
    @sar.pack_decisions(
      a,
      columns,
      if with_input {
        Some(vin)
      } else {
        None
      },
      name,
    ) {
    Ok(r) => r
    Err(e) => invalid_records(e)
  }
}

///|
#export_name("calibrate")
pub fn fit(
  a : @sar.Network,
  r : @sar.Records,
  only_ls : Bool,
) -> @sar.Coefficients? {
  if only_ls {
    @sar.solve(a, r)
  } else {
    @sar.calibrate(a, r)
  }
}

///|
#export_name("reconstructed")
pub fn reconstructed(
  a : @sar.Network,
  r : @sar.Records,
  c : @sar.Coefficients,
) -> FixedArray[Double] {
  @sar.reconstruct_samples(a, r, c)
}

///|
#export_name("errorRms")
pub fn rms(r : @sar.Records, c : @sar.Coefficients) -> Double {
  @sar.rms(r, c)
}
