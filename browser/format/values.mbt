///|
/// Number#toFixed and Number#toLocaleString are browser primitives.
/// Keep ADC units, invalid readings and negative zero consistent in every view.
extern "js" fn fixed(x : Double, digits : Int32) -> String =
  #| (x, digits) => x.toFixed(digits)

///|
extern "js" fn number(text : String) -> Double =
  #| text => Number(text)

///|
pub extern "js" fn decimal(x : Double) -> String =
  #| x => String(x)

///|
pub extern "js" fn thousands(x : Double) -> String =
  #| x => x.toLocaleString("en-US")

///|
/// Unavailable readings in browser tables can also be undefined.
fn displayable(x : Double) -> Bool = "Number" "isFinite"

///|
pub fn metric(x : Double, digits : Int32) -> String {
  if !displayable(x) {
    return "—"
  }
  let raw = fixed(x, digits)
  if raw.has_prefix("-") && number(raw) == 0.0 {
    raw[1:].to_owned()
  } else {
    raw
  }
}

///|
pub fn short(x : Double, digits : Int32) -> String {
  if !displayable(x) {
    return "—"
  }
  decimal(number(fixed(x, digits)))
}

///|
pub fn hz(f : Double, digits : Int32) -> String {
  if !displayable(f) {
    return "—"
  }
  let mag = f.abs() * (1.0 + 1.0e-12)
  if mag >= 1.0e9 {
    short(f / 1.0e9, digits) + " GHz"
  } else if mag >= 1.0e6 {
    short(f / 1.0e6, digits) + " MHz"
  } else if mag >= 1.0e3 {
    short(f / 1.0e3, digits) + " kHz"
  } else {
    short(f, digits) + " Hz"
  }
}

///|
pub fn time_label(seconds : Double, digits : Int32) -> String {
  if seconds == 0.0 {
    return "0 s"
  }
  for
    scale in [
      (1.0, "s"),
      (1.0e-3, "ms"),
      (1.0e-6, "µs"),
      (1.0e-9, "ns"),
      (1.0e-12, "ps"),
    ] {
    if seconds.abs() >= scale.0 * 0.999999999 {
      return short(seconds / scale.0, digits) + " " + scale.1
    }
  }
  short(seconds / 1.0e-15, digits) + " fs"
}

///|
pub extern "js" fn significant(value : Double, digits : Int32) -> Double =
  #| (x,n) => Number(x.toPrecision(n))

///|
pub extern "js" fn scientific(value : Double, digits : Int32) -> String =
  #| (x,n) => x.toExponential(n)

///|
pub extern "js" fn precision(value : Double, digits : Int32) -> String =
  #| (x,n) => x.toPrecision(n)

///|
/// Use the same Unicode compatibility fold for catalog indexing and queries.
pub extern "js" fn normalized_unicode(text : String) -> String =
  #| text=>text.normalize("NFKC").toLowerCase()
