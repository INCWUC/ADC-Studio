///|
fn rounded_bound(x : Double) -> Double {
  @format.significant(x, 15)
}

///|
#export_name("surveyPresets")
pub fn survey_presets(d : String) -> FixedArray[@bench.Bounds] {
  @bench.presets(d)
}

///|
#export_name("surveyBounds")
pub fn survey_bounds(b : @bench.Bounds) -> @bench.Interval {
  @bench.interval(b, rounded_bound)
}

///|
#export_name("convertRange")
pub fn convert_range(b : @bench.Bounds, unit : Int32) -> @bench.Bounds {
  @bench.convert_unit(b, unit, rounded_bound, @format.decimal)
}
