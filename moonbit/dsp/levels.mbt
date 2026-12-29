///|
/// Full scale is the peak of a unit-amplitude sine. Floor at -300 dB
/// to keep empty display bins separate from invalid measurement results.
pub fn power_db(power : Double) -> Double {
  10.0 * @math.log10(if power < 1.0e-30 { 1.0e-30 } else { power })
}

///|
/// Convert a dBFS amplitude to a linear peak ratio.
pub fn amplitude(db : Double) -> Double {
  @math.pow(10.0, db / 20.0)
}

///|
/// Offset-binary quantization uses half-open intervals, including for
/// code-centre records. Double carries every unsigned code through 32 bits.
pub fn offset_code(value : Double, bits : Int32) -> Double {
  let size = @math.pow(2.0, bits.to_double())
  let code = @math.floor((value + 1.0) * size * 0.5)
  if code < 0.0 {
    0.0
  } else if code >= size {
    size - 1.0
  } else {
    code
  }
}
