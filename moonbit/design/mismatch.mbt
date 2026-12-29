///|
pub(all) struct ArrayPlan {
  bits : Int32
  cu : Double
  sigma : Double
  parasitic : Double
  seed : Int32
  label : String
  percent : Double
  t : String
}

///|
pub fn ArrayPlan::build(p : ArrayPlan) -> Capacitors? {
  capacitor_array(
    p.bits,
    p.cu,
    p.sigma,
    p.parasitic,
    p.t,
    p.seed,
    p.label,
    p.percent,
  )
}

///|
pub fn absolute_peak(v : FixedArray[Double]) -> Double {
  let mut peak = 0.0
  for x in v {
    if x.is_finite() {
      peak = Double::max(peak, x.abs())
    }
  }
  peak
}

///|
pub(all) struct Mismatch {
  p : ArrayPlan
  inl : FixedArray[Double]
  dnl : FixedArray[Double]
}

///|
/// Keep only the peaks from each generated transfer. Using consecutive
/// seeds makes any unusual trial reproducible as a single array.
pub fn mismatch(p : ArrayPlan, trials : Int32) -> Mismatch? {
  if trials < 1 || trials > 1024 || p.bits < 4 || p.bits > 12 {
    return None
  }
  let inl = FixedArray::make(trials, 0.0)
  let dnl = FixedArray::make(trials, 0.0)
  for i in 0..<trials {
    let single = { ..p, seed: p.seed + i, }
    guard single.build() is Some(array) else { return None }
    inl[i] = absolute_peak(array.inl)
    dnl[i] = absolute_peak(array.dnl)
  }
  Some({ p, inl, dnl, })
}
