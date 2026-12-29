///|
#export_name("timeLabel")
pub fn time_label(x : Double, digits : Int32) -> String {
  @format.time_label(x, digits)
}

///|
#export_name("formatNumber")
pub fn metric(x : Double, digits : Int32) -> String {
  @format.metric(x, digits)
}

///|
#export_name("shortDecimal")
pub fn short(x : Double, digits : Int32) -> String {
  @format.short(x, digits)
}

///|
#export_name("formatHz")
pub fn hz(x : Double, digits : Int32) -> String {
  @format.hz(x, digits)
}

///|
#export_name("formatCount")
pub fn thousands(x : Double) -> String {
  @format.thousands(x)
}
