///|
pub(all) struct Limits {
  sndr : Double
  sfdr : Double
  enob : Double
}

///|
/// Requirements are inclusive, but clipping and unstable FFT frames
/// require review before a pass/fail result can be trusted.
pub fn grade(
  v : Limits,
  clip : Int32,
  unstable : Bool,
  limits : Limits,
) -> String {
  if clip != 0 || unstable || v.sndr > 200.0 {
    return "需复核"
  }
  if v.sndr < limits.sndr || v.sfdr < limits.sfdr || v.enob < limits.enob {
    return "未达标"
  }
  if !v.sndr.is_finite() || !v.sfdr.is_finite() || !v.enob.is_finite() {
    return "需复核"
  }
  "达标"
}

///|
pub(all) struct BatchStats {
  count : Int32
  average : Double
  sigma : Double
  min : Double
  index : Int32
}

///|
/// Unreadable and unresolved measurements do not enter the mean or the
/// sample standard deviation. Keep the index of the first minimum.
pub fn statistics(values : FixedArray[Double]) -> BatchStats {
  let mut total = 0.0
  let mut count = 0
  let mut low = @double.not_a_number
  let mut index = -1
  for i in 0..<values.length() {
    let v = values[i]
    if !v.is_finite() {
      continue
    }
    if index < 0 || v < low {
      low = v
      index = i
    }
    total = total + v
    count = count + 1
  }
  let average = total / count.to_double()
  let mut variance = 0.0
  for v in values {
    if v.is_finite() {
      let delta = v - average
      variance = variance + delta * delta
    }
  }
  let sigma = if count < 2 {
    @double.not_a_number
  } else {
    (variance / (count - 1).to_double()).sqrt()
  }
  { count, average, sigma, min: low, index, }
}

///|
pub(all) struct Scan {
  start : Double
  end : Double
  step : Double
  tolerance : Double
}

///|
pub fn delay_count(o : Scan) -> Int32 {
  let count = ((o.end - o.start) / o.step + 1.0e-8).floor() + 1.0
  if o.step > 0.0 &&
    count >= 3.0 &&
    count <= 201.0 &&
    o.tolerance >= 0.0 &&
    o.tolerance <= 10.0 {
    count.to_int()
  } else {
    0
  }
}

///|
pub(all) struct DelayRow {
  phase : Double
  sndr : Double
  enob : Double
  sfdr : Double
  peak : Int32
  changed : Double
  transitions : Int32
  reason : String
  near : Int32
}

///|
pub(all) struct Plateau {
  lo : Int32
  hi : Int32
  pick : Int32
  floor : Double
}

///|
/// Select a stable window, not the isolated maximum. A change in peak,
/// comparator uncertainty or a transition can split a digital plateau.
pub fn plateau(
  rows : FixedArray[DelayRow],
  tolerance : Double,
  digital : Bool,
) -> Plateau? {
  let windows : Array[Plateau] = []
  let mut lo = 0
  let mut best = @double.neg_infinity
  for hi in 0..<rows.length() {
    let row = rows[hi]
    if row.reason != "" || !row.sndr.is_finite() || row.near > 0 {
      lo = hi + 1
      continue
    }
    if hi > 0 &&
      (
        row.peak != rows[hi - 1].peak ||
        (digital && (row.changed != 0.0 || row.transitions > 0))
      ) {
      lo = hi
    }
    while hi - lo >= 2 {
      let mut low = @double.infinity
      let mut high = @double.neg_infinity
      for i in lo..<(hi + 1) {
        low = Double::min(low, rows[i].sndr)
        high = Double::max(high, rows[i].sndr)
      }
      if high - low <= tolerance {
        windows.push({ lo, hi, pick: (lo + hi) / 2, floor: low, })
        best = Double::max(best, low)
        break
      }
      lo = lo + 1
    }
  }
  let mut chosen : Plateau? = None
  for w in windows {
    if w.floor < best - tolerance {
      continue
    }
    if chosen is Some(old) {
      let length = w.hi - w.lo
      let prior = old.hi - old.lo
      if prior > length || (prior == length && old.floor >= w.floor) {
        continue
      }
    }
    chosen = Some(w)
  }
  chosen
}

///|
/// Acquisition supplies samples for one phase at a time. Avoid retaining
/// the whole sweep, especially for multi-frame FFTs with long input records.
pub(all) struct Trial {
  samples : FixedArray[Double]
  sndr : Double
  enob : Double
  sfdr : Double
  peak : Int32
  transitions : Int32
  near : Int32
  clip : Int32
  deltaPct : Double
  warning : String
  reason : String
}

///|
pub fn sweep(
  o : Scan,
  digital : Bool,
  read : (Int32, Double) -> Trial,
  progress : (Int32) -> Unit,
) -> FixedArray[DelayRow] {
  let nan = @double.not_a_number
  let rows : Array[DelayRow] = []
  let mut previous : FixedArray[Double]? = None
  for i in 0..<delay_count(o) {
    let phase = o.start + i.to_double() * o.step
    let v = read(i, phase)
    let mut changed = nan
    let fail = v.reason != "" || !v.sndr.is_finite()
    let reason = if v.reason != "" {
      v.reason
    } else if fail {
      "SNDR 不可用"
    } else if v.clip > 0 {
      "超出满量程"
    } else if v.deltaPct > 0.5 {
      "时钟间隔波动超过 0.5%"
    } else if v.near > 0 {
      "位线靠近阈值"
    } else if v.warning != "" {
      v.warning
    } else if v.sndr > 200.0 {
      "接近数值精度"
    } else {
      ""
    }
    if fail {
      previous = None
    } else if digital {
      if previous is Some(x) &&
        x.length() == v.samples.length() &&
        x.length() > 0 {
        let mut changes = 0
        for j in 0..<x.length() {
          if x[j] != v.samples[j] {
            changes = changes + 1
          }
        }
        changed = changes.to_double() / x.length().to_double()
      }
      previous = Some(v.samples)
    }
    rows.push({
      phase,
      sndr: if fail {
        nan
      } else {
        v.sndr
      },
      enob: v.enob,
      sfdr: v.sfdr,
      peak: v.peak,
      transitions: v.transitions,
      changed,
      near: v.near,
      reason,
    })
    progress(i + 1)
  }
  FixedArray::from_array(rows[:])
}
