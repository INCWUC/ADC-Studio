///|
/// Full-scale normalized samples with the applied sample rate in Hz.
/// Amplitudes outside [-1, 1] are retained for clipping diagnostics.
pub(all) struct Record {
  samples : FixedArray[Double]
  rate_hz : Double
}

///|
pub(all) enum Encoding {
  OffsetBinary
  TwosComplement
  SignedInteger
}

///|
#derive(Debug)
pub suberror RecordError {
  InvalidWidth(Int32)
  InvalidRate(Double)
  InvalidCode(Int32)
  InvalidPlan
  InsufficientSamples
  InvalidSample(Int32)
}

///|
/// Convert exact integer codes to the same normalized scale as the GUI.
/// The first invalid word is reported by zero-based index. Floating-point
/// input accommodates positive unsigned 32-bit codes on both backends.
pub fn Record::from_codes(
  codes : FixedArray[Double],
  bits : Int32,
  rate_hz : Double,
  encoding~ : Encoding = OffsetBinary,
) -> Record raise RecordError {
  if bits < 1 || bits > 32 {
    raise InvalidWidth(bits)
  }
  if !(rate_hz >= 0.001 && rate_hz <= 1.0e14) {
    raise InvalidRate(rate_hz)
  }
  let samples = @dsp.zeroes(codes.length())
  let half = @math.pow(2.0, (bits - 1).to_double())
  let signed = encoding is SignedInteger
  for i in 0..<codes.length() {
    let v = codes[i]
    if !v.is_finite() ||
      v.floor() != v ||
      (if signed { v < -half || v >= half } else { v < 0.0 || v >= 2.0 * half }) {
      raise InvalidCode(i)
    }
    samples[i] = match encoding {
      OffsetBinary => v / half - 1.0
      SignedInteger => v / half
      TwosComplement =>
        if v >= half {
          (v - 2.0 * half) / half
        } else {
          v / half
        }
    }
  }
  { samples, rate_hz, }
}

///|
/// Analyze contiguous, non-overlapping frames. When the caller supplies
/// an exact record, the FFT pipeline reuses it directly. An optional
/// frequency selects manual peak search; otherwise search the given band.
pub fn Record::spectrum(
  self : Record,
  n : Int32,
  start~ : Int32 = 0,
  frames~ : Int32 = 1,
  window~ : String = "Hann",
  osr~ : Double = 1.0,
  frequency_hz? : Double,
  harmonics~ : Int32 = 5,
  exclude_dc~ : Int32 = 0,
  radius? : Int32,
) -> @dsp.Spectrum raise RecordError {
  let search : @dsp.Search = match frequency_hz {
    Some(f) => Manual(f)
    None => if osr > 1.0 { InBand } else { Full }
  }
  let width = radius.unwrap_or(
    if window == "Rectangular" {
      0
    } else {
      @dsp.window_coefficients(window).length()
    },
  )
  let p : @dsp.SpectrumConfig = {
    n,
    fs: self.rate_hz,
    osr,
    window,
    orders: harmonics,
    search,
    guard_bins: exclude_dc,
    radius: width,
    frames,
  }
  if !p.valid() || start < 0 {
    raise InvalidPlan
  }
  let length = n * frames
  if start > self.samples.length() || length > self.samples.length() - start {
    raise InsufficientSamples
  }
  let segment = if start == 0 && length == self.samples.length() {
    self.samples
  } else {
    let x = @dsp.zeroes(length)
    for i in 0..<length {
      x[i] = self.samples[start + i]
    }
    x
  }
  guard @dsp.analyze(segment, p) is Some(result) else {
    for i in 0..<length {
      if !segment[i].is_finite() {
        raise InvalidSample(start + i)
      }
    }
    raise InvalidPlan
  }
  result
}

///|
/// Reuse the normalized waveform, leaving its time axis and diagnostics on
/// the original capture. Callers can inspect timing before selecting an FFT.
pub fn Record::from_capture(value : @wave.Capture) -> Record {
  { samples: value.values.samples, rate_hz: value.timing.fs, }
}
