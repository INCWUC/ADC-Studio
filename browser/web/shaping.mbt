///|
#export_name("poly")
pub fn polynomial(roots : FixedArray[@shaping.Root]) -> FixedArray[Double] {
  @shaping.polynomial(roots)
}

///|
#export_name("ntfPower")
pub fn root_power(
  z : FixedArray[@shaping.Root],
  p : FixedArray[@shaping.Root],
  f : Double,
) -> Double {
  @shaping.root_power(z, p, f)
}

///|
#export_name("ntfResponse")
pub fn response(
  z : FixedArray[@shaping.Root],
  p : FixedArray[@shaping.Root],
  osr : Double,
  bits : Int32,
) -> @shaping.NtfResponse {
  @shaping.response(z, p, osr, bits)
}

///|
#export_name("designPreset")
pub fn preset(order : Int32) -> @shaping.Design? {
  @shaping.preset(order)
}
