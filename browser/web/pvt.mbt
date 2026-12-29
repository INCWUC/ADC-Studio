///|
#export_name("batchTable")
pub fn batch_table(
  rows : FixedArray[@bench.Condition],
  limits : @bench.Limits,
  plan : @report.RunPlan?,
) -> FixedArray[FixedArray[TableValue]] {
  flatten_cells(@report.batch_table(rows, limits, plan))
}
