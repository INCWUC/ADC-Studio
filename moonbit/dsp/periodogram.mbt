///|
/// Frame statistics before the weighted DC correction.
pub(all) struct Frame {
  sum : Double
  low : Double
  high : Double
  clipped : Int32
}

///|
/// A streaming averager retains one complex frame and the absolute
/// one-sided spectrum. It never allocates frames × bins storage.
pub struct Averager {
  n : Int32
  frames : Int32
  plan : FftPlan
  window : Taper
  re : FixedArray[Double]
  im : FixedArray[Double]
  power : FixedArray[Double]
  mut accepted : Int32
}

///|
pub fn Averager::new(n : Int32, frames : Int32, window : String) -> Averager? {
  if frames < 1 || frames > 128 || n < 2 || n > 1048576 {
    return None
  }
  guard taper(window, n) is Some(w) else { return None }
  guard FftPlan::new(n) is Some(plan) else { return None }
  Some({
    n,
    frames,
    plan,
    window: w,
    re: zeroes(n),
    im: zeroes(n),
    power: zeroes(n / 2 + 1),
    accepted: 0,
  })
}

///|
/// Fold the negative-frequency energy into the positive-frequency bins.
/// The DC and even-length Nyquist bins have no distinct partner.
pub fn Averager::push(
  self : Averager,
  data : FixedArray[Double],
  start : Int32,
) -> Frame? {
  let n = self.n
  if start < 0 || start > data.length() - n || self.accepted >= self.frames {
    return None
  }
  let mut dc = 0.0
  let mut sum = 0.0
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  let mut clipped = 0
  let t = self.window.samples
  for i in 0..<n {
    let v = data[start + i]
    if !v.is_finite() {
      return None
    }
    dc = dc + v * t[i]
    sum = sum + v
    if v < low {
      low = v
    }
    if v > high {
      high = v
    }
    if v.abs() > 1.00000001 {
      clipped = clipped + 1
    }
  }
  dc = dc / self.window.sum
  let re = self.re
  let im = self.im
  for i in 0..<n {
    re[i] = (data[start + i] - dc) * t[i]
    im[i] = 0.0
  }
  if !self.plan.forward(re, im) {
    return None
  }
  let denom = n.to_double() * self.window.energy
  let frames = self.frames.to_double()
  for i in 0..<self.power.length() {
    let weight = if i == 0 || i * 2 == n { 2.0 } else { 4.0 }
    let e = (re[i] * re[i] + im[i] * im[i]) * weight / denom
    self.power[i] = self.power[i] + e / frames
    re[i] = e
  }
  self.accepted = self.accepted + 1
  Some({ sum, low, high, clipped, })
}

///|
/// Return the mean only after all requested frames have been accumulated.
pub fn Averager::finish(self : Averager) -> FixedArray[Double]? {
  if self.accepted == self.frames {
    Some(self.power)
  } else {
    None
  }
}
