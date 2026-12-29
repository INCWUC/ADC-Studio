///|
/// A numeric draft before conversion to an integer FFT configuration.
/// UI fields can be fractional or temporarily blank (NaN). Never truncate
/// invalid drafts to a nearby valid plan before reporting an error.
pub(all) struct Draft {
  fs : Double
  n : Double
  osr : Double
  start : Double
  frames : Double
  dcBins : Double
  radius : Double
  nh : Double
  manual : Bool
  fin : Double
}

///|
pub(all) enum DraftIssue {
  Frames
  LowBand
  Radius
  Input
  Blocked
  TooShort
  Sampling
  Start
  Length
  Bandwidth
  Harmonics
}

///|
pub fn Draft::issue(self : Draft, available : Int32) -> DraftIssue? {
  fn integer(x : Double) -> Bool {
    x.is_finite() && x == x.floor()
  }
  let length = available.to_double()
  if !integer(self.frames) || self.frames < 1.0 || self.frames > 128.0 {
    return Some(Frames)
  }
  if !integer(self.dcBins) ||
    self.dcBins < 0.0 ||
    self.dcBins > (self.n / 2.0 / self.osr).floor() - 12.0 {
    return Some(LowBand)
  }
  if !integer(self.radius) || self.radius < 0.0 || self.radius > 64.0 {
    return Some(Radius)
  }
  if self.manual && !(self.fin > 0.0 && self.fin < self.fs / 2.0) {
    return Some(Input)
  }
  if self.manual && (self.fin * self.n / self.fs + 0.5).floor() <= self.dcBins {
    return Some(Blocked)
  }
  if self.start + self.n * self.frames > length && self.frames > 1.0 {
    return Some(TooShort)
  }
  if !(self.fs >= 1.0e-3 && self.fs <= 1.0e14) {
    return Some(Sampling)
  }
  if !integer(self.start) || self.start < 0.0 || self.start + self.n > length {
    return Some(Start)
  }
  if !integer(self.n) || self.n < 64.0 || self.n > 1048576.0 {
    return Some(Length)
  }
  if !(self.osr >= 1.0 && self.n / (2.0 * self.osr) >= 12.0) {
    return Some(Bandwidth)
  }
  if !integer(self.nh) || self.nh < 2.0 || self.nh > 12.0 {
    return Some(Harmonics)
  }
  None
}
