///|
pub(all) struct SampleEncoding {
  bits : Int32
  mode : String
  twos : Bool
  normalizedBy : Double
  offset : Double
}

///|
/// Time stamps belong to the input record. When a segment starts after
/// the first sample, retain its absolute origin in both columns and plots.
pub fn sample_time(
  times : FixedArray[Double],
  i : Int32,
  fs : Double,
) -> Double {
  if i >= 0 && i < times.length() {
    times[i]
  } else {
    i.to_double() / fs
  }
}

///|
pub fn captured_rate(times : FixedArray[Double], fallback : Double) -> Double {
  let n = times.length()
  if n > 1 && times[n - 1] > times[0] {
    (n - 1).to_double() / (times[n - 1] - times[0])
  } else {
    fallback
  }
}

///|
/// Decode the original integer convention using exact Double arithmetic,
/// including the top half of the unsigned 32-bit range.
pub fn SampleEncoding::original(s : SampleEncoding, value : Double) -> Double {
  if s.bits <= 0 {
    return value * s.normalizedBy + s.offset
  }
  let code = @dsp.offset_code(value, s.bits)
  let half = (1U << (s.bits - 1)).to_double()
  if s.mode == "signed" {
    code - half
  } else if s.twos {
    if code < half {
      code + half
    } else {
      code - half
    }
  } else {
    code
  }
}

///|
pub fn samples_csv(
  x : FixedArray[Double],
  start : Int32,
  times : FixedArray[Double],
  fs : Double,
  encoding : SampleEncoding,
  decimal : (Double) -> String,
) -> FixedArray[String] {
  if start < 0 ||
    encoding.bits < 0 ||
    encoding.bits > 32 ||
    fs <= 0.0 ||
    !fs.is_finite() ||
    (times.length() > 0 && start > times.length() - x.length()) {
    return []
  }
  let codes = encoding.bits > 0
  let captured = encoding.mode != ""
  let mut header = "time_s,normalized"
  if codes {
    header += ",offset_binary_code"
  }
  if captured {
    header += if codes { ",input_code" } else { ",input_value" }
  }
  numeric_csv(header, x.length(), fn(i) {
    let v = x[i]
    let time = sample_time(times, start + i, fs)
    let mut row = decimal(time) + "," + decimal(v)
    if codes {
      row += "," + decimal(@dsp.offset_code(v, encoding.bits))
    }
    if captured {
      row += "," + decimal(encoding.original(v))
    }
    row
  })
}

///|
/// Export every bin without the peak-hold reduction used by the chart.
pub fn spectrum_csv(
  spectrum : FixedArray[Double],
  power : FixedArray[Double],
  df : Double,
  decimal : (Double) -> String,
) -> FixedArray[String] {
  if df <= 0.0 || !df.is_finite() || spectrum.length() != power.length() {
    return []
  }
  numeric_csv(
    "frequency_Hz,amplitude_dBFS,power_relative_FS,PSD_dBFS_per_Hz",
    power.length(),
    fn(i) {
      decimal(i.to_double() * df) +
      "," +
      decimal(spectrum[i]) +
      "," +
      decimal(power[i]) +
      "," +
      decimal(@dsp.power_db(power[i] / df))
    },
  )
}
