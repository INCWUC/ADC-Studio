///|
#export_name("coherent")
pub fn coherent(fs : Double, n : Int32, target : Double) -> @design.Sampling? {
  @design.coherent(fs, n, target)
}

///|
#export_name("adcFom")
pub fn fom(sndr : Double, bw : Double, power : Double) -> @design.Fom {
  @design.fom(sndr, bw, power)
}

///|
#export_name("budget")
pub fn budget(
  enob : Double,
  fspp : Double,
  bw : Double,
  osr : Double,
  temp : Double,
  freq : Double,
) -> @design.NoiseBudget {
  @design.budget(enob, fspp, bw, osr, temp, freq)
}

///|
#export_name("settling")
pub fn settling(
  fs : Double,
  bits : Double,
  allocation : Double,
) -> @design.Settling {
  @design.settling(fs, bits, allocation)
}

///|
#export_name("basicSar")
pub fn binary_steps(
  bits : Int32,
  value : Double,
) -> FixedArray[@design.BinaryStep] {
  @design.binary_steps(bits, value)
}

///|
#export_name("centroid")
pub fn centroid(bits : Int32) -> @design.ArrayLayout? {
  @design.centroid(bits)
}

///|
#export_name("switchTrace")
pub fn ideal_switch(
  bits : Int32,
  input : Double,
  vref : Double,
  cu : Double,
  mcs : Bool,
) -> FixedArray[@design.IdealStep] {
  @design.ideal_switch(bits, input, vref, cu, mcs)
}

///|
#export_name("capArray")
pub fn capacitor_array(
  bits : Int32,
  cu : Double,
  sigma : Double,
  parasitic : Double,
  topology : String,
  seed : Int32,
  label : String,
  percent : Double,
) -> @design.Capacitors? {
  @design.capacitor_array(
    bits, cu, sigma, parasitic, topology, seed, label, percent,
  )
}

///|
#export_name("cdacStream")
pub fn cdac_stream(
  values : FixedArray[Double],
  bits : Int32,
) -> FixedArray[Double]? {
  @design.cdac_stream(values, bits)
}
