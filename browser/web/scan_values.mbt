///|
#export_name("loopGains")
pub fn gains() -> FixedArray[Double] {
  @shaping.gains()
}

///|
#export_name("loopLeaks")
pub fn leaks() -> FixedArray[Double] {
  @shaping.leaks()
}

///|
#export_name("loopTypes")
pub fn architecture_names() -> FixedArray[String] {
  @shaping.architecture_names()
}

///|
#export_name("loopLabel")
pub fn architecture_label(name : String) -> String {
  @shaping.architecture_label(name)
}

///|
#export_name("omissionNames")
pub fn omission_names() -> FixedArray[String] {
  @shaping.omission_names()
}

///|
#export_name("omissionLabel")
pub fn omission_label(k : String) -> String {
  @shaping.omission_label(k)
}

///|
#export_name("nearestBin")
pub fn nearest_bin(x : Double, n : Int32, osr : Int32) -> Int32 {
  @shaping.nearest_bin(x, n, osr)
}
