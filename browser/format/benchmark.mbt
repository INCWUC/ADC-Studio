///|
/// Common formatting for design points, the benchmark and the survey.
pub fn concise(value : Double) -> String {
  let x = value.abs()
  if (x > 0.0 && x < 0.001) || x >= 1.0e5 {
    scientific(value, 2)
  } else {
    short(value, 3)
  }
}

///|
fn plottable(n : Double, key : String) -> Bool {
  displayable(n) && ((key != "power" && key != "walden") || n > 0.0)
}

///|
pub fn reading(n : Double, axis : String) -> String {
  if !plottable(n, axis) {
    return "—"
  }
  match axis {
    "power" =>
      if n >= 1.0 {
        concise(n) + " W"
      } else if n >= 1.0e-3 {
        concise(n * 1.0e3) + " mW"
      } else if n >= 1.0e-6 {
        concise(n * 1.0e6) + " µW"
      } else {
        concise(n * 1.0e9) + " nW"
      }
    "walden" => concise(n) + " fJ/step"
    _ => metric(n, 2) + " dB"
  }
}

///|
pub fn difference(n : Double, base : Double, axis : String) -> String {
  if !plottable(n, axis) || !plottable(base, axis) {
    return "—"
  }
  if axis == "power" || axis == "walden" {
    return concise(n / base) + " ×"
  }
  let delta = number(fixed(n - base, 2))
  (if delta > 0.0 { "+" } else { "" }) + metric(delta, 2) + " dB"
}

///|
pub fn rate(fs : Double) -> String {
  hz(fs, 3).replace_all(old="Hz", new="S/s")
}
