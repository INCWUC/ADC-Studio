///|
#export_name("compareSar")
pub fn compare_sar(a : @sar.Network) -> FixedArray[Double] {
  @sar.comparison_sndr(a).unwrap_or(FixedArray::make(3, @double.not_a_number))
}
