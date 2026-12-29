///|
/// Power calculator inputs in MHz, volts, microamps and dB.
pub(all) struct PowerPlan {
  fs : Double
  supply : Double
  bits : Int32
  staticUA : Double
  osr : Double
  sndr : Double
}

///|
pub(all) struct PowerBudget {
  events : FixedArray[Int32]
  microwatts : FixedArray[Double]
  total : Double
  per_sample : Double
  performance : Fom
}

///|
/// Event energies (pJ) for the CDAC, comparator, decision logic and clock.
/// Comparator and logic switch once per decision. Static bias is continuous.
pub fn power(plan : PowerPlan, energy : FixedArray[Double]) -> PowerBudget? {
  if energy.length() != 4 ||
    energy.iter().any(fn(n) { !n.is_finite() || n < 0.0 }) ||
    plan.fs <= 0.0 ||
    plan.supply <= 0.0 ||
    plan.staticUA < 0.0 ||
    plan.osr < 1.0 ||
    plan.bits < 1 ||
    !plan.fs.is_finite() ||
    !plan.supply.is_finite() ||
    !plan.staticUA.is_finite() ||
    !plan.osr.is_finite() ||
    !plan.sndr.is_finite() {
    return None
  }
  let events : FixedArray[Int32] = [1, plan.bits, plan.bits, 1, 0]
  let microwatts = FixedArray::makei(5, fn(i) {
    if i == 4 {
      plan.supply * plan.staticUA
    } else {
      energy[i] * plan.fs * events[i].to_double()
    }
  })
  let mut total = 0.0
  for v in microwatts {
    total += v
  }
  if !total.is_finite() {
    return None
  }
  let performance = fom(
    plan.sndr,
    plan.fs * 1.0e6 / (plan.osr * 2.0),
    total * 1.0e-6,
  )
  Some({ events, microwatts, total, per_sample: total / plan.fs, performance, })
}

///|
pub(all) struct Allocation {
  shares : FixedArray[Double]
  amplitude : FixedArray[Double]
  capacitor_pf : Double
}

///|
/// Relative weights refer to noise power. Voltage contributions scale with
/// their square roots. The first component is the sampling switch.
pub fn allocate(
  noise : NoiseBudget,
  osr : Double,
  weights : FixedArray[Double],
) -> Allocation? {
  if weights.length() == 0 ||
    weights[0] <= 0.0 ||
    osr < 1.0 ||
    !osr.is_finite() ||
    noise.e <= 0.0 ||
    !noise.e.is_finite() ||
    noise.kT < 0.0 ||
    !noise.kT.is_finite() {
    return None
  }
  let mut total = 0.0
  for v in weights {
    if v < 0.0 || !v.is_finite() {
      return None
    }
    total += v
  }
  if !total.is_finite() {
    return None
  }
  let shares = FixedArray::makei(weights.length(), fn(i) { weights[i] / total })
  let amplitude = FixedArray::makei(weights.length(), fn(i) {
    noise.e * shares[i].sqrt()
  })
  let capacitor_pf = noise.kT / (amplitude[0] * amplitude[0] * osr) * 1.0e12
  Some({ shares, amplitude, capacitor_pf, })
}
