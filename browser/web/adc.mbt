///|
#export_name("dbp")
pub fn dbp(x : Double) -> Double {
  @dsp.power_db(x)
}

///|
#export_name("amp")
pub fn amp(db : Double) -> Double {
  @dsp.amplitude(db)
}

///|
#export_name("offsetCode")
pub fn offset_code(v : Double, bits : Int32) -> Double {
  @dsp.offset_code(v, bits)
}

///|
#export_name("planFft")
pub fn plan_fft(n : Int32) -> (FixedArray[Double], FixedArray[Double]) -> Bool {
  match @dsp.FftPlan::new(n) {
    None => fn(_re, _im) { false }
    Some(plan) => fn(re, im) { plan.forward(re, im) }
  }
}
