///|
#export_name("surveyPlot")
pub fn plot(
  rows : FixedArray[@bench.Observation],
  targets : FixedArray[@bench.Observation],
  view : @bench.Viewport,
) -> @bench.Plot {
  @bench.plot(rows, targets, view)
}
