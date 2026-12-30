///|
/// Strict decimal input for SI readings. Do not interpret hexadecimal,
/// digit separators, Infinity, internal spaces or incomplete exponents.
pub fn numeric(text : String, signed : Bool) -> Double {
  let invalid = @double.not_a_number
  let s = text.trim_by(fn(c) { c.is_whitespace() || c == '\uFEFF' }).to_owned()
  let n = s.length()
  let mut start = 0
  if signed && n > 0 && "+-".contains_code_unit(s[0]) {
    start = 1
  }
  let mut i = digits_end(s, start)
  let integral = i > start
  if i < n && s[i].to_int() == 46 {
    let end = digits_end(s, i + 1)
    if !integral && end == i + 1 {
      return invalid
    }
    i = end
  } else if !integral {
    return invalid
  }
  if i < n && "eE".contains_code_unit(s[i]) {
    i += 1
    if i < n && "+-".contains_code_unit(s[i]) {
      i += 1
    }
    let last = digits_end(s, i)
    if i == last {
      return invalid
    }
    i = last
  }
  if i != n {
    return invalid
  }
  @wave.decimal(s.trim_start(chars="+").to_owned())
}

///|
/// Canonical design values are stored in Hz and W. Unknown power is
/// different from a measured zero, which is an invalid design point.
pub(all) struct DesignPoint {
  name : String
  source : String
  review : Int32
  fs : Double
  bw : Double
  sndr : Double
  fin : Double
  power : Double
  known : Bool
}

///|
pub fn DesignPoint::issue(self : DesignPoint) -> String {
  design_issue(
    self.name,
    self.fs,
    self.bw,
    self.sndr,
    if self.known {
      Some(self.power)
    } else {
      None
    },
  )
}

///|
pub fn DesignPoint::manual(self : DesignPoint) -> DesignPoint {
  { ..self, source: "manual", fin: @double.not_a_number, review: -1, }
}

///|
pub fn DesignPoint::reading(self : DesignPoint, key : String) -> Double {
  match key {
    "fs" => self.fs
    "bw" => self.bw
    "sndr" => self.sndr
    "power" => if self.known { self.power } else { @double.not_a_number }
    "schreier" | "walden" if self.known => {
      let f = @design.fom(self.sndr, self.bw, self.power)
      if key == "walden" {
        f.walden
      } else {
        f.schreier
      }
    }
    _ => @double.not_a_number
  }
}

///|
pub fn si_scale(key : String, unit : Int32) -> Double {
  let base = if key == "power" { 1.0e-9 } else { 1.0 }
  base * @math.pow(1000.0, unit.to_double())
}

///|
pub fn si_unit(key : String, value : Double) -> Int32 {
  if !value.is_finite() || value <= 0.0 {
    return 2
  }
  let exponent = (@math.log10(value / si_scale(key, 0)) / 3.0 + 1.0e-12)
    .floor()
    .to_int()
  Int32::max(0, Int32::min(3, exponent))
}

///|
/// Altering an operating condition detaches the point from the captured
/// input. Entering measured power alone preserves its provenance.
pub fn DesignPoint::edit(
  self : DesignPoint,
  key : String,
  text : String,
  unit : Int32,
  round : (Double) -> Double,
) -> DesignPoint {
  if key == "name" {
    return { ..self, name: text, }
  }
  let value = numeric(text, true)
  let v = round(
    value *
    (if key == "power" { 1.0e-9 } else { 1.0 }) *
    @math.pow(1000.0, unit.to_double()),
  )
  match key {
    "fs" => { ..self.manual(), fs: v, }
    "bw" => { ..self.manual(), bw: v, }
    "sndr" => { ..self.manual(), sndr: value, }
    "power" => { ..self, power: v, known: text.trim() != "", }
    _ => self
  }
}

///|
pub fn DesignPoint::apply_milliwatts(
  self : DesignPoint,
  raw : String,
) -> DesignPoint {
  let text = raw.trim().to_owned()
  { ..self, power: numeric(text, false) / 1000.0, known: text != "", }
}

///|
pub fn design_name(source : String) -> String {
  match source {
    "demo" => "示例 FFT"
    "fft" => "FFT 快照"
    "pvt" => "PVT 快照"
    "pvtDemo" => "PVT 示例"
    _ => "手动输入"
  }
}

///|
pub fn design_letter(i : Int32) -> String {
  if i >= 0 && i < 6 {
    "ABCDEF"[i:i + 1].to_owned()
  } else {
    ""
  }
}
