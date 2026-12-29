///|
/// The applied FFT is shared by the analysis pages. All arrays remain
/// read-only views of the original buffers held by the browser.
pub(all) struct Applied {
  frames : Int32?
  fs : Double
  n : Int32
  osr : Double
  start : Int32
  win : String
  nh : Int32
}

///|
pub(all) struct Measurement {
  p : Applied
  df : Double
  frames : Int32
  snr : Double
  sndr : Double
  enob : Double
  sfdr : Double
  thd : Double
  signalHz : Double
  dc : Double
  min : Double
  max : Double
  enbw : Double
  floor : Double
  density : Double
  leakage : Bool
  offsetBins : Double
  clip : Int32
  spectrum : FixedArray[Double]
  power : FixedArray[Double]
  x : FixedArray[Double]
  last : Int32
  half : Int32
  peak : Int32
  globalPeak : Int32
  radius : Int32
  dcBins : Int32
  spurBin : Int32
  noiseDb : Double
  integratedRms : Double
  slope : Double
  slopeFit : Double
  slopeGroups : Int32
  slopeLo : Double
  slopeHi : Double
  reason : String
  search : String
  tones : FixedArray[@dsp.Tone]
  spurs : FixedArray[@dsp.Spur]
  stability : Spread
  segments : FixedArray[Frame]
}

///|
pub(all) struct Focus {
  bin : Int32
  title : String
}

///|
fn quantity(v : Double, digits~ : Int32 = 2) -> String {
  @format.metric(v, digits)
}

///|
fn ticks_text(n : Int32) -> String {
  @format.thousands(n.to_double())
}

///|
fn frequency(v : Double, digits~ : Int32 = 3) -> String {
  @format.hz(v, digits)
}

///|
fn compact(v : Double, digits~ : Int32 = 3) -> String {
  @format.short(v, digits)
}
