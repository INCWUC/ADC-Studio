///|
pub(all) struct CornerFields {
  process : String
  vdd : Double
  temp : Double
  run : String
}

///|
#export_name("corner")
pub fn corner(s : String) -> CornerFields {
  let c = @bench.corner(s)
  {
    process: c.process,
    vdd: c.vdd.unwrap_or(@double.not_a_number),
    temp: c.temp.unwrap_or(@double.not_a_number),
    run: c.run.unwrap_or(""),
  }
}

///|
#export_name("delayExample")
pub fn delay_example() -> String {
  @bench.delay_csv()
}

///|
#export_name("pvtExamples")
pub fn pvt_examples() -> FixedArray[@bench.Example] {
  @bench.batch_csv()
}

///|
extern "js" fn remap_error(message : String) -> @bench.Remap =
  #| message => { throw Error(message) }

///|
#export_name("remap")
pub fn remap(
  channels : FixedArray[@bench.ChannelRef],
  signals : FixedArray[String],
  edge : Bool,
  clock : String,
  time : Int32,
  axis : String,
) -> @bench.Remap {
  @bench.remap(channels, signals, edge, clock, time, axis) catch {
    @bench.Missing(msg) => remap_error(msg)
  }
}
