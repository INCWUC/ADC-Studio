///|
/// Summaries are computed on the completed prefix, so cancelling a job
/// leaves a meaningful partial cohort. Sort a copy, never the export order.
pub(all) struct YieldReport {
  ordered : FixedArray[Trial]
  passed : Int32
  missing : Int32
  reversed : Int32
  maximum : Double
  ceiling : Double
  bins : FixedArray[Double]
}

///|
pub fn yield_report(trials : FixedArray[Trial]) -> YieldReport {
  let ordered = trials.iter().to_array()
  ordered.sort_by(fn(a, b) {
    if a.pass != b.pass {
      return if a.pass { 1 } else { -1 }
    }
    if a.missing != b.missing {
      return b.missing.compare(a.missing)
    }
    if a.reversals != b.reversals {
      return b.reversals.compare(a.reversals)
    }
    if a.dnl != b.dnl {
      return b.dnl.compare(a.dnl)
    }
    0
  })
  let mut passed = 0
  let mut missing = 0
  let mut reversed = 0
  let mut maximum = 0.0
  for t in trials {
    if t.pass {
      passed += 1
    }
    if t.missing > 0 {
      missing += 1
    }
    if t.reversals > 0 {
      reversed += 1
    }
    if t.dnl.is_finite() {
      maximum = Double::max(t.dnl, maximum)
    }
  }
  let bins = FixedArray::make(16, 0.0)
  let mut high = 0.0
  for t in trials {
    if !t.dnl.is_finite() {
      continue
    }
    let raw = if maximum == 0.0 { 0.0 } else { 16.0 * t.dnl / maximum }
    let j = Int32::max(0, Int32::min(15, raw.floor().to_int()))
    bins[j] += 1.0
    high = Double::max(high, bins[j])
  }
  let ceiling = (high * 1.05 / 5.0).ceil() * 5.0
  {
    ordered: FixedArray::from_array(ordered[:]),
    passed,
    missing,
    reversed,
    maximum,
    ceiling,
    bins,
  }
}
