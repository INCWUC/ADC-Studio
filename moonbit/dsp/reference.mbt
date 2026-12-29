///|
/// Largest normalized period deviation from the requested sample rate.
/// No explicit time vector denotes a uniform row-sampled record.
pub fn spacing_error(
  times : FixedArray[Double],
  start : Int32,
  n : Int32,
  fs : Double,
) -> Double {
  if times.length() == 0 {
    return 0.0
  }
  if start < 0 ||
    n < 1 ||
    n > times.length() - start ||
    !fs.is_finite() ||
    fs <= 0.0 {
    return @double.infinity
  }
  let mut worst = 0.0
  for i in (start + 1)..<(start + n) {
    let error = ((times[i] - times[i - 1]) * fs - 1.0).abs()
    if !error.is_finite() {
      return @double.infinity
    }
    worst = Double::max(worst, error)
  }
  worst
}

///|
/// Compare a single input segment at the output passband. Never include a
/// partial fundamental mask in either the signal or the residual bucket.
pub fn reference_sndr(
  power : FixedArray[Double],
  df : Double,
  bw : Double,
  peak : Int32,
  guard_bins : Int32,
  radius : Int32,
  usable : Bool,
) -> Double {
  let nan = @double.not_a_number
  if !usable ||
    df <= 0.0 ||
    bw <= 0.0 ||
    !df.is_finite() ||
    !bw.is_finite() ||
    radius < 0 ||
    guard_bins < 0 ||
    peak <= guard_bins + radius {
    return nan
  }
  let end = (bw / df + 1.0e-9).floor()
  if end >= power.length().to_double() || end < (peak + radius).to_double() {
    return nan
  }
  let mut signal = 0.0
  let mut residual = 0.0
  for k in (guard_bins + 1)..<=end.to_int() {
    if (k - peak).abs() <= radius {
      signal += power[k]
    } else {
      residual += power[k]
    }
  }
  if signal > 1.0e-28 && residual > 1.0e-28 {
    power_db(signal) - power_db(residual)
  } else {
    nan
  }
}
