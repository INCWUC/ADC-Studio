///|
#export_name("cadenceSample")
pub fn cadence_sample(kind : String) -> String {
  @wave.cadence_example(
    kind, @format.scientific, @format.precision, @format.decimal,
  )
}
