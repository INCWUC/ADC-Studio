///|
/// Search policy. A supplied tone frequency is measured in Hz.
pub(all) enum Search {
  Full
  InBand
  Manual(Double)
}

///|
/// The analysis band is [0, fs/(2 osr)]. Guarded bins include DC.
pub(all) struct SpectrumConfig {
  n : Int32
  fs : Double
  osr : Double
  window : String
  orders : Int32
  search : Search
  guard_bins : Int32
  radius : Int32
  frames : Int32
}

///|
pub(all) struct Tone {
  order : Int32
  bin : Int32
  freq : Double
  db : Double
  dbc : Double
  inside : Bool
  mut overlap : Bool
  edge : Bool
  empty : Bool
}

///|
pub(all) struct Integration {
  peak : Int32
  global_peak : Int32
  delta : Double
  tones : FixedArray[Tone]
  signal : Double
  distortion : Double
  noise : Double
  count : Int32
  reason : String
  sndr : Double
}

///|
fn last_bin(p : SpectrumConfig) -> Int32 {
  (p.n.to_double() / 2.0 / p.osr + 1.0e-9).floor().to_int()
}

///|
pub fn SpectrumConfig::valid(self : SpectrumConfig) -> Bool {
  self.n >= 64 &&
  self.n <= 1048576 &&
  self.fs >= 0.001 &&
  self.fs <= 1.0e14 &&
  self.osr >= 1.0 &&
  self.n.to_double() / (2.0 * self.osr) >= 12.0 &&
  self.orders >= 2 &&
  self.orders <= 12 &&
  self.frames >= 1 &&
  self.frames <= 128 &&
  self.radius >= 0 &&
  self.radius <= 64 &&
  self.guard_bins >= 0 &&
  self.guard_bins <= (self.n.to_double() / 2.0 / self.osr).floor().to_int() - 12 &&
  window_coefficients(self.window).length() > 0 &&
  (match self.search {
    Manual(fin) =>
      fin > 0.0 &&
      fin < self.fs / 2.0 &&
      (fin * self.n.to_double() / self.fs + 0.5).floor().to_int() >
      self.guard_bins
    _ => true
  })
}

///|
/// Measurements below the power floor and unresolved masks are missing,
/// rather than perfect distortion or infinite performance.
fn ratio_db(valid : Bool, top : Double, bottom : Double) -> Double {
  if valid && top > 1.0e-28 && bottom > 1.0e-28 {
    power_db(top) - power_db(bottom)
  } else {
    @double.not_a_number
  }
}

///|
fn integrate(
  power : FixedArray[Double],
  p : SpectrumConfig,
  low : Double,
  high : Double,
  bins : FixedArray[Int32],
) -> Integration {
  let half = p.n / 2
  let last = last_bin(p)
  let n = p.n.to_double()
  let df = p.fs / n
  let from = p.guard_bins + 1
  let search_end = match p.search {
    InBand => last
    _ => half
  }
  let mut peak = from
  let mut global_peak = from
  for i in from..<(half + 1) {
    if power[i] > power[global_peak] {
      global_peak = i
    }
    if i <= search_end && power[i] > power[peak] {
      peak = i
    }
  }
  let delta = match p.search {
    Manual(fin) => {
      peak = (fin / df + 0.5).floor().to_int()
      fin / df - peak.to_double()
    }
    _ => peak_offset(p.window, power, peak, p.n)
  }
  let center = peak.to_double() + delta
  bins.fill(0)
  let tones : Array[Tone] = []
  let mut distortion = 0.0
  let mut signal = 0.0
  let mut noise = 0.0
  for k in 1..<(p.orders + 1) {
    let raw = center * k.to_double() % n
    let folded = if raw < n - raw { raw } else { n - raw }
    let i = Int32::min(half, (folded + 0.5).floor().to_int())
    let lo = Int32::max(from, i - p.radius)
    let hi = Int32::min(half, i + p.radius)
    let mut overlap = i - p.radius <= p.guard_bins
    // Compare against all earlier harmonics, including a previous collision
    // that never claimed a bin. Flag both participants.
    for prev in tones {
      if (prev.bin - i).abs() <= 2 * p.radius {
        prev.overlap = true
        overlap = true
      }
    }
    let inside = folded <= n / (2.0 * p.osr) + 1.0e-6
    let edge = (last < half && lo <= last && (hi > last || !inside)) ||
      (k == 1 && inside && (i + p.radius > last || 2 * i == p.n))
    let stop = if inside { Int32::min(last, hi) } else { hi }
    let mut a = 0.0
    for j = lo; j <= stop; j = j + 1 {
      a = a + power[j]
    }
    if !overlap && inside {
      for j = lo; j <= stop; j = j + 1 {
        bins[j] = k
      }
      if k == 1 {
        signal = a
      } else {
        distortion = distortion + a
      }
    }
    let db = power_db(a)
    tones.push({
      order: k,
      bin: i,
      freq: folded * df,
      db,
      dbc: if k == 1 {
        0.0
      } else {
        db - tones[0].db
      },
      inside,
      overlap,
      edge,
      empty: if k == 1 {
        high - low < 1.0e-14 || a <= 1.0e-28
      } else {
        tones[0].empty
      },
    })
  }
  let mut count = 0
  for i in from..<(last + 1) {
    if bins[i] == 0 {
      noise = noise + power[i]
      count = count + 1
    }
  }
  let reason = if high - low < 1.0e-14 {
    "数据没有交流分量"
  } else if !tones[0].inside {
    "基波超出分析带宽"
  } else if peak - p.radius <= p.guard_bins || tones[0].edge {
    "基波过于接近直流或带宽边界"
  } else if signal <= 1.0e-28 {
    "选定的基波没有足够能量"
  } else if count < 3 {
    "有效噪声频点不足"
  } else if tones[0].overlap {
    "基波与折叠谐波无法分离"
  } else {
    ""
  }
  let sndr = ratio_db(reason == "", signal, noise + distortion)
  {
    peak,
    global_peak,
    delta,
    tones: FixedArray::from_array(tones[:]),
    signal,
    distortion,
    noise,
    count,
    reason,
    sndr,
  }
}
