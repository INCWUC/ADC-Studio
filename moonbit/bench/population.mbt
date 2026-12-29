///|
pub(all) struct Bin {
  count : Int32
  low : Double
  high : Double
}

///|
pub(all) struct Histogram {
  low : Double
  high : Double
  count : Int32
  maximum : Int32
  buckets : FixedArray[Bin]
}

///|
/// Equal-width bins from finite measurements only. A constant population
/// belongs to a single bin, including a single valid Monte Carlo trial.
pub fn histogram(values : FixedArray[Double]) -> Histogram? {
  let mut count = 0
  let mut low = @double.infinity
  let mut high = @double.neg_infinity
  for v in values {
    if v.is_finite() {
      count += 1
      low = Double::min(low, v)
      high = Double::max(high, v)
    }
  }
  if count == 0 {
    return None
  }
  let n = if high == low {
    1
  } else {
    Int32::min(24, count.to_double().sqrt().ceil().to_int() + 1)
  }
  let bins = FixedArray::make(n, 0)
  let mut maximum = 0
  for v in values {
    if !v.is_finite() {
      continue
    }
    let index = if n == 1 {
      0
    } else {
      Int32::min(
        n - 1,
        ((v - low) / (high - low) * n.to_double()).floor().to_int(),
      )
    }
    bins[index] += 1
    maximum = Int32::max(maximum, bins[index])
  }
  let buckets : FixedArray[Bin] = FixedArray::makei(n, fn(i) {
    let left = low + i.to_double() * (high - low) / n.to_double()
    let right = low + (i + 1).to_double() * (high - low) / n.to_double()
    { count: bins[i], low: left, high: right, }
  })
  Some({ low, high, count, maximum, buckets, })
}

///|
/// A successful result records the observed sampling rate and the signal
/// actually used. The shared batch plan is reported separately.
pub(all) struct Metrics {
  sndr : Double
  sfdr : Double
  enob : Double
  snr : Double
  thd : Double
  fin : Double
  level : Double
  fs : Double
  signal : String
  acquisition : String
  notes : String
  clip : Int32
  unstable : Bool
}

///|
pub(all) struct Condition {
  index : Int32
  name : String
  process : String
  vdd : Double
  temp : Double
  run : String
  problem : String
  result : Metrics?
}

///|
pub fn Condition::metric(row : Condition, key : String) -> Double {
  guard row.result is Some(value) else { return @double.not_a_number }
  match key {
    "sndr" => value.sndr
    "sfdr" => value.sfdr
    "enob" => value.enob
    "snr" => value.snr
    "thd" => value.thd
    _ => @double.not_a_number
  }
}

///|
pub fn Condition::grade(row : Condition, limits : Limits) -> String {
  guard row.result is Some(r) else { return "失败" }
  grade(
    { sndr: r.sndr, sfdr: r.sfdr, enob: r.enob, },
    r.clip,
    r.unstable,
    limits,
  )
}

///|
pub fn Limits::threshold(limits : Limits, key : String) -> Double {
  match key {
    "sndr" => limits.sndr
    "sfdr" => limits.sfdr
    "enob" => limits.enob
    _ => @double.not_a_number
  }
}

///|
pub(all) struct Overview {
  values : FixedArray[Double]
  stats : BatchStats
  positions : FixedArray[Int32]
  passed : Int32
  failed : Int32
  review : Int32
}

///|
/// Compute summary metrics over the complete batch. Filters apply only
/// to displayed rows, never to the yield denominator or exported minima.
pub fn summarize_pvt(
  rows : FixedArray[Condition],
  limits : Limits,
  key : String,
  filter : String,
  order : String,
  by_name : (String, String) -> Int32,
) -> Overview {
  let values = FixedArray::makei(rows.length(), fn(i) { rows[i].metric(key) })
  let stats = statistics(values)
  let visible : Array[Int32] = []
  let mut passed = 0
  let mut failed = 0
  let mut review = 0
  for i in 0..<rows.length() {
    let r = rows[i]
    let status = r.grade(limits)
    if status == "达标" {
      passed += 1
    }
    if r.result is None {
      failed += 1
    }
    if status == "需复核" {
      review += 1
    }
    let visible_row = match filter {
      "out" => status != "达标"
      "errors" => r.result is None
      "pass" => status == "达标"
      _ => true
    }
    if visible_row {
      visible.push(i)
    }
  }
  fn rank(i : Int32) -> Double {
    if values[i].is_finite() {
      values[i]
    } else {
      @double.infinity
    }
  }
  if order == "low" || order == "name" {
    visible.sort_by(fn(a, b) {
      let result = if order == "low" {
        rank(a).compare(rank(b))
      } else {
        by_name(rows[a].name, rows[b].name)
      }
      if result == 0 {
        a.compare(b)
      } else {
        result
      }
    })
  }
  {
    values,
    stats,
    positions: FixedArray::from_array(visible[:]),
    passed,
    failed,
    review,
  }
}

///|
/// Add or remove an overlay without changing the source-row order.
pub fn toggle_case(
  selected : FixedArray[Int32],
  index : Int32,
  limit~ : Int32 = 6,
) -> FixedArray[Int32] {
  let existing = selected.iter().any(fn(n) { n == index })
  if index < 0 || (!existing && selected.length() >= limit) {
    return selected
  }
  let out = selected.iter().filter(fn(n) { n != index }).to_array()
  if !existing {
    out.push(index)
  }
  FixedArray::from_array(out[:])
}
