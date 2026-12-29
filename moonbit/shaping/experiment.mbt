///|
/// Preserve a manually chosen tone when the record length changes. An
/// automatic tone is still automatic, including after an OSR change.
pub fn LoopConfig::rescale(
  self : LoopConfig,
  n : Int32,
  osr : Int32,
) -> LoopConfig {
  if self.n <= 0 ||
    !(n is (4096 | 8192 | 16384 | 32768 | 65536)) ||
    !(osr is (2 | 4 | 8 | 16 | 32 | 64 | 128)) {
    return self
  }
  let bin = if self.bin == 0 {
    0
  } else {
    nearest_bin(
      self.bin.to_double() * n.to_double() / self.n.to_double(),
      n,
      osr,
    )
  }
  { ..self, n, osr, bin, }
}

///|
/// The physical array owns calibration coefficients and error sources.
/// Switching to a different quantizer detaches those overrides.
pub fn LoopConfig::use_shared(self : LoopConfig, shared : Bool) -> LoopConfig {
  if self.shared == shared {
    return self
  }
  { ..self, shared, output: "nominal", omit: [], quantized: false, }
}

///|
pub fn LoopConfig::mask_error(
  self : LoopConfig,
  name : String,
  masked : Bool,
) -> LoopConfig {
  if !self.shared || !omission_names().iter().any(fn(s) { s == name }) {
    return self
  }
  if self.omit.iter().any(fn(k) { k == name }) == masked {
    return self
  }
  let keys : Array[String] = []
  for k in self.omit {
    if k != name {
      keys.push(k)
    }
  }
  if masked {
    keys.push(name)
  }
  { ..self, omit: FixedArray::from_array(keys[:]), }
}

///|
pub fn LoopConfig::quiet(self : LoopConfig) -> LoopConfig {
  {
    ..self,
    thermal: false,
    sampleNoise: 0.0,
    noise: 0.0,
    jitter: 0.0,
    resNoise: 0.0,
  }
}

///|
pub fn LoopConfig::can_scan_gain(self : LoopConfig) -> Bool {
  self.architecture != "SAR" && self.architecture != "Custom"
}

///|
pub(all) struct ScanStatistics {
  count : Int32
  best : Int32
  low : Double
  high : Double
  mean : Double
  deviation : Double
}

///|
/// Retain row positions so a pending or failed trial cannot move the
/// selected configuration. Equal best scores keep the earlier case.
/// Deviation is the sample standard deviation of the dB readings.
pub fn scan_statistics(rows : FixedArray[TrialResult?]) -> ScanStatistics {
  let mut count = 0
  let mut best = -1
  let mut sum = 0.0
  let mut low = @double.infinity
  let mut high = -@double.infinity
  for i in 0..<rows.length() {
    guard rows[i] is Some(v) else { continue }
    if v.error != "" || !v.sndr.is_finite() {
      continue
    }
    count += 1
    sum += v.sndr
    low = Double::min(low, v.sndr)
    if v.sndr > high {
      best = i
      high = v.sndr
    }
  }
  let missing = @double.not_a_number
  if count == 0 {
    return {
      count,
      best,
      low: missing,
      high: missing,
      mean: missing,
      deviation: missing,
    }
  }
  let mean = sum / count.to_double()
  let mut squares = 0.0
  for row in rows {
    guard row is Some(v) else { continue }
    if v.error != "" || !v.sndr.is_finite() {
      continue
    }
    let diff = v.sndr - mean
    squares += diff * diff
  }
  let deviation = if count < 2 {
    missing
  } else {
    (squares / (count - 1).to_double()).sqrt()
  }
  { count, best, low, high, mean, deviation, }
}

///|
/// Pick the longest supported single frame that fits both the analysis
/// selection and the available samples. Preserve the reference bandwidth
/// as far as a power-of-two OSR and a strictly in-band odd tone allow.
pub fn LoopConfig::align_to(
  self : LoopConfig,
  fs : Double,
  n : Int32,
  available : Int32,
  win : String,
  reference_osr : Double,
  fin : Double,
) -> LoopConfig? {
  if self.shared ||
    fs < 1000.0 ||
    fs > 1.0e11 ||
    !fs.is_finite() ||
    !fin.is_finite() ||
    fin < 0.0 ||
    fin >= fs / 4.0 ||
    !reference_osr.is_finite() {
    return None
  }
  let limit = Int32::min(n, available)
  if limit < 4096 {
    return None
  }
  let mut size = 4096
  while size < 65536 && size * 2 <= limit {
    size *= 2
  }
  let mut osr = 2
  while osr < 128 &&
        (osr * 2).to_double() <= reference_osr &&
        fin < fs / 2.0 / (osr * 2).to_double() {
    osr *= 2
  }
  let bin = nearest_bin(fin * size.to_double() / fs, size, osr)
  let next = { ..self, fs, n: size, osr, win, bin, }
  if next.valid() {
    Some(next)
  } else {
    None
  }
}

///|
/// Apply the same odd excitation bin to the lightweight NTF quantizer
/// and the more detailed trial-level EF model.
fn excitation_bin(n : Int32, osr : Double) -> Int32 {
  Int32::max(3, 2 * (n.to_double() * 0.1 / osr + 0.5).floor().to_int() + 1)
}

///|
pub fn Design::experiment(
  self : Design,
  bits : Int32,
  osr : Int32,
  level : Double,
) -> LoopConfig? {
  if osr <= 0 {
    return None
  }
  let base = defaults()
  let p = {
    ..base,
    architecture: "Custom",
    bits,
    osr,
    level,
    design: self,
    noise: 0.0,
    win: "Rectangular",
    bin: excitation_bin(base.n, osr.to_double()),
  }
  if p.valid() {
    Some(p)
  } else {
    None
  }
}
