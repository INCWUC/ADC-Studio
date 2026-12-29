///|
#export_name("sarRecords")
pub fn records(a : @sar.Network, n : Int32, sine : Bool) -> @sar.Records? {
  @sar.records(a, n, sine)
}

///|
extern "js" fn invalid_records(message : String) -> @sar.Records =
  #| (message) => { throw new Error(message) }

///|
#export_name("readDecisions")
pub fn read_decisions(
  a : @sar.Network,
  fields : FixedArray[@sar.DecisionField],
  reference : Bool,
  name : String,
) -> @sar.Records {
  match @sar.read_decisions(a, fields, reference, name) {
    Ok(r) => r
    Err(e) => invalid_records(e)
  }
}

///|
#export_name("validCoefficients")
pub fn valid_coefficients(c : @sar.Coefficients, n : Int32) -> Bool {
  c.valid(n)
}

///|
#export_name("sarIssue")
pub fn sar_issue(c : @sar.Config) -> String {
  c.issue()
}

///|
#export_name("parseWeights")
pub fn parse_weights(s : String) -> FixedArray[Double]? {
  @sar.parse_weights(s, @wave.decimal)
}

///|
#export_name("trainingRows")
pub fn training_rows(
  a : @sar.Network,
  r : @sar.Records,
) -> FixedArray[FixedArray[TableValue]] {
  let levels = (1 << a.c.bits).to_double()
  FixedArray::makei(r.x.length() + 1, fn(row) {
    FixedArray::makei(a.n + 1, fn(col) {
      if row == 0 {
        return table_label(if col == 0 { "VIN" } else { "D" + col.to_string() })
      }
      if col == 0 {
        return table_reading(r.x[row - 1] * a.c.vref / levels)
      }
      table_reading(((r.masks[row - 1] >> (col - 1)) & 1).to_double())
    })
  })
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
