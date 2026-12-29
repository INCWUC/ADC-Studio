///|
#export_name("concise")
pub fn concise(v : Double) -> String {
  @format.concise(v)
}

///|
#export_name("reading")
pub fn reading(n : Double, key : String) -> String {
  @format.reading(n, key)
}

///|
#export_name("difference")
pub fn difference(n : Double, base : Double, key : String) -> String {
  @format.difference(n, base, key)
}
