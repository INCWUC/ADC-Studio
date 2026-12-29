///|
#export_name("alignmentExample")
pub fn alignment_example(rows : FixedArray[@sar.SwitchStep]) -> String {
  @sar.alignment_example(rows, @format.decimal)
}
