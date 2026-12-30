///|
#export_name("indexedBits")
pub fn indexed_bits(
  time : FixedArray[Bool],
  start : Int32,
  bits : Int32,
) -> FixedArray[Int32] {
  @wave.indexed_bits(time, start, bits)
}
