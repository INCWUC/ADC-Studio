///|
#export_name("cdacNetlist")
pub fn cdac_netlist(
  a : @design.Capacitors,
  parasitic : Double,
) -> @netlist.Subcircuit {
  @netlist.cdac(a, parasitic, @format.precision, @format.decimal)
}

///|
#export_name("spectreSar")
pub fn export_sar(a : @sar.Network) -> String {
  @netlist.differential(a, @format.precision)
}
