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

///|
#export_name("normal")
pub fn normal(seed : Int32) -> () -> Double {
  @dsp.normal(seed)
}

///|
#export_name("demoValues")
pub fn demo_values(mode : Int32) -> FixedArray[Double] {
  @dsp.demo_samples(mode)
}

///|
#export_name("histogram")
pub fn histogram(
  samples : FixedArray[Double],
  bits : Int32,
) -> FixedArray[Double]? {
  @linearity.histogram(samples, bits)
}

///|
#export_name("staticDNL")
pub fn interior(counts : FixedArray[Double]) -> @linearity.Interior? {
  @linearity.interior(counts)
}

///|
#export_name("exampleCounts")
pub fn example_counts(bits : Int32, mode : String) -> FixedArray[Double]? {
  @linearity.example_counts(bits, mode)
}

///|
#export_name("measureDensity")
pub fn measure_density(
  counts : FixedArray[Double],
  o : @linearity.Options,
  valid : Bool,
) -> @linearity.Density? {
  @linearity.measure(counts, o, valid)
}

///|
#export_name("halfband")
pub fn halfband(n : Int32) -> FixedArray[Double]? {
  @dsp.halfband(n)
}

///|
#export_name("autoFactor")
pub fn auto_factor(osr : Double) -> Int32 {
  @dsp.factor_for(osr)
}

///|
#export_name("firResponse")
pub fn fir_response(p : @dsp.FirPlan) -> @dsp.FirResponse? {
  @dsp.fir_response(p)
}

///|
#export_name("minimumInput")
pub fn minimum_input(p : @dsp.FirPlan) -> Int32 {
  @dsp.minimum_input(p)
}

///|
#export_name("decimate")
pub fn decimate(
  input : FixedArray[Double],
  p : @dsp.FirPlan,
) -> @dsp.Decimation? {
  @dsp.decimate(input, p)
}

///|
#export_name("outputTimes")
pub fn output_times(
  out : @dsp.Decimation,
  fs : Double,
  start : Double,
  factor : Int32,
) -> FixedArray[Double]? {
  out.times(fs, start, factor)
}

///|
#export_name("twoToneSamples")
pub fn two_tone_samples() -> FixedArray[Double] {
  @dsp.two_tone()
}

///|
#export_name("toneBounds")
pub fn tone_bounds(
  df : Double,
  dc : Int32,
  last : Int32,
  half : Int32,
  radius : Int32,
  p : @dsp.TonePlan,
) -> @dsp.Band {
  @dsp.tone_bounds(df, dc, last, half, radius, p)
}

///|
extern "js" fn invalid_tones(msg : String) -> @dsp.Multitone =
  #| (message) => { throw new Error(message) }

///|
#export_name("measureTones")
pub fn measure_tones(
  power : FixedArray[Double],
  fs : Double,
  n : Int32,
  window : String,
  b : @dsp.Band,
  p : @dsp.TonePlan,
) -> @dsp.Multitone {
  match @dsp.measure_tones(power, fs, n, window, b, p) {
    Ok(result) => result
    Err(e) => invalid_tones(e)
  }
}
