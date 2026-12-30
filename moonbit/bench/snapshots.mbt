///|
/// The applied FFT grid is part of the result. Do not infer power or
/// retain a waveform, file path, or acquisition settings in a map point.
pub fn spectrum_point(
  fs : Double,
  osr : Double,
  sndr : Double,
  fin : Double,
  example : Bool,
) -> DesignPoint {
  {
    name: "我的 ADC",
    source: if example {
      "demo"
    } else {
      "fft"
    },
    fs,
    bw: fs / (2.0 * osr),
    sndr,
    fin,
    review: -1,
    known: false,
    power: @double.not_a_number,
  }
}

///|
/// Only known process codes and numeric readings may appear in the name.
/// The original filename can contain a simulation path or internal identifiers.
fn Condition::public_name(
  row : Condition,
  decimal : (Double) -> String,
) -> String {
  let parts : Array[String] = []
  if row.process is ("TT" | "FF" | "SS" | "FS" | "SF" | "TYP" | "SLOW" | "FAST") {
    parts.push(row.process)
  }
  if row.vdd.is_finite() {
    parts.push(decimal(row.vdd) + "V")
  }
  if row.temp.is_finite() {
    parts.push(decimal(row.temp) + "°C")
  }
  if row.run != "" && digits_end(row.run, 0) == row.run.length() {
    parts.push("MC" + row.run)
  }
  let text = if parts.is_empty() {
    "工况 " + (row.index + 1).to_string()
  } else {
    parts[:].join(" ")
  }
  text[:Int32::min(32, text.length())].to_owned()
}

///|
/// fs is the locked sampling rate used to calculate the spectrum. The
/// original timestamp-derived rate in row.result remains diagnostic only.
pub fn Condition::design_point(
  row : Condition,
  fs : Double,
  osr : Double,
  example : Bool,
  decimal : (Double) -> String,
) -> DesignPoint? {
  guard row.result is Some(r) else { return None }
  if row.problem != "" || !r.sndr.is_finite() {
    return None
  }
  let check = r.clip != 0 ||
    r.unstable ||
    r.sndr > 200.0 ||
    !r.sfdr.is_finite() ||
    !r.enob.is_finite()
  Some({
    ..spectrum_point(fs, osr, r.sndr, r.fin, example),
    name: row.public_name(decimal),
    source: if example {
      "pvtDemo"
    } else {
      "pvt"
    },
    review: if check {
      1
    } else {
      0
    },
  })
}

///|
/// The original project schema stores the selected reference once and
/// keeps other designs in their display order. Retain their identities.
pub(all) struct Selection[T] {
  design : T
  index : Int32
  others : FixedArray[T]
}

///|
pub fn[T] Comparison::selection(self : Comparison[T]) -> Selection[T]? {
  let i = self.reference
  let n = self.points.length()
  if i < 0 || i >= n || n > 6 {
    return None
  }
  Some({
    design: self.points[i],
    index: i,
    others: FixedArray::makei(n - 1, fn(k) {
      self.points[if k < i { k } else { k + 1 }]
    }),
  })
}

///|
pub fn[T] Selection::comparison(self : Selection[T]) -> Comparison[T]? {
  let i = self.index
  let n = self.others.length()
  if i < 0 || i > n || n >= 6 {
    return None
  }
  let points = FixedArray::makei(n + 1, fn(k) {
    if k == i {
      self.design
    } else {
      self.others[if k < i { k } else { k - 1 }]
    }
  })
  Some({ points, reference: i, })
}
