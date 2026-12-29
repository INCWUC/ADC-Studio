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

///|
#export_name("windowCoefficients")
pub fn window_coefficients(s : String) -> FixedArray[Double] {
  @dsp.window_coefficients(s)
}

///|
#export_name("peakOffset")
pub fn peak_offset(
  s : String,
  power : FixedArray[Double],
  k : Int32,
  n : Int32,
) -> Double {
  @dsp.peak_offset(s, power, k, n)
}

///|
#export_name("noiseTrend")
pub fn trend(
  x : FixedArray[Double],
  mask : FixedArray[Int32],
  df : Double,
  first : Int32,
  stop : Int32,
  max_per_band : Double,
) -> @dsp.Trend {
  @dsp.noise_trend(x, mask, df, first, stop, max_per_band)
}

///|
#export_name("analyzeSpectrum")
pub fn analyze_spectrum(
  x : FixedArray[Double],
  n : Int32,
  fs : Double,
  window : String,
  osr : Double,
  orders : Int32,
  frames : Int32,
  dc_bins : Int32,
  radius : Int32,
  search : String,
  fin : Double,
) -> @dsp.Spectrum? {
  let config : @dsp.SpectrumConfig = {
    n,
    fs,
    window,
    osr,
    orders,
    frames,
    guard_bins: dc_bins,
    radius,
    search: match search {
      "manual" => Manual(fin)
      "band" => InBand
      _ => Full
    },
  }
  @dsp.analyze(x, config)
}
