///|
#export_name("sameSamples")
pub fn same_samples(a : FixedArray[Double], b : FixedArray[Double]) -> Bool {
  @session.same_samples(a, b)
}

///|
#export_name("projectChecksum")
pub fn project_checksum(bytes : Bytes) -> Double {
  @session.project_checksum(bytes).to_double()
}

///|
#export_name("validTrace")
pub fn valid_trace(data : FixedArray[Double], ordered : Bool) -> Bool {
  @session.valid_trace(data, ordered)
}

///|
#export_name("sessionLimit")
pub fn session_limit() -> Int32 {
  @session.RECORD_LIMIT
}
