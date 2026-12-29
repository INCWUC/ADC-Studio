///|
pub(all) struct Bounds {
  min : String
  max : String
  unit : Int32
}

///|
pub(all) struct Interval {
  low : Double
  high : Double
  active : Bool
  error : String
}

///|
/// Convert decimal kilo/mega/giga base units. The rounding policy is
/// injected by the host. Keep the upper and lower endpoints inclusive.
pub fn scaled(
  text : String,
  exponent : Int32,
  round : (Double) -> Double,
) -> Double {
  round(numeric(text, false) * @math.pow(1000.0, exponent.to_double()))
}

///|
pub fn interval(b : Bounds, round : (Double) -> Double) -> Interval {
  let left = b.min.trim() != ""
  let right = b.max.trim() != ""
  let low = if left { scaled(b.min, b.unit, round) } else { 0.0 }
  let high = if right { scaled(b.max, b.unit, round) } else { @double.infinity }
  let error = if !low.is_finite() || (right && !high.is_finite()) {
    "请输入非负数"
  } else if low > high {
    "下限不能高于上限"
  } else {
    ""
  }
  { low, high, error, active: left || right, }
}

///|
pub fn convert_unit(
  b : Bounds,
  unit : Int32,
  round : (Double) -> Double,
  format : (Double) -> String,
) -> Bounds {
  fn read(s : String) -> String {
    let value = scaled(s, b.unit - unit, round)
    if value.is_finite() {
      format(value)
    } else {
      s
    }
  }
  { min: read(b.min), max: read(b.max), unit, }
}

///|
pub fn presets(dimension : String) -> FixedArray[Bounds] {
  let unit = if dimension == "fs" { 2 } else { 1 }
  [
    { min: "", max: "", unit: 2, },
    { min: "", max: "1", unit, },
    { min: "1", max: "10", unit, },
    { min: "10", max: "100", unit, },
    { min: "100", max: "1000", unit, },
    { min: "1", max: "10", unit: unit + 1, },
    { min: "10", max: "100", unit: unit + 1, },
    { min: "100", max: "", unit: unit + 1, },
  ]
}
