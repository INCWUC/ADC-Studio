///|
/// Compare every switching policy at the same target code centre. Energy
/// is the net work of the reference sources in fJ, including returned
/// charge. A low-energy policy with a large code error is not equivalent.
pub(all) struct SwitchResult {
  energy : Double
  error : Int32
}

///|
pub(all) struct EnergyStats {
  mean : Double
  peak : Int32
  count : Int32
}

///|
pub fn switching_policies() -> FixedArray[String] {
  ["conventional", "vcm", "mcs", "mono", "split", "custom"]
}

///|
pub fn energy_trial(a : Network, code : Int32) -> FixedArray[SwitchResult]? {
  let m = 1 << a.c.bits
  if code < 0 || code >= m {
    return None
  }
  let input = (code.to_double() + 0.5) / m.to_double()
  let modes = switching_policies()
  Some(
    FixedArray::makei(modes.length(), fn(i) {
      let run = switching(a, modes[i], input, false)
      { energy: run.energy, error: (run.code - code).abs(), }
    }),
  )
}

///|
pub fn energy_stats(
  rows : FixedArray[FixedArray[SwitchResult]],
) -> FixedArray[EnergyStats] {
  FixedArray::makei(switching_policies().length(), fn(i) {
    let mut sum = 0.0
    let mut count = 0
    let mut peak = 0
    let mut trials = 0
    for r in rows {
      if i >= r.length() {
        continue
      }
      let v = r[i]
      sum += v.energy
      if v.error != 0 {
        count += 1
      }
      peak = Int32::max(peak, v.error)
      trials += 1
    }
    let mean = if trials > 0 {
      sum / trials.to_double()
    } else {
      @double.not_a_number
    }
    { mean, peak, count, }
  })
}

///|
/// Simulate held VP, VN and comparator output around each clock edge.
/// The exported coordinates use ns and are intended for alignment tests.
pub fn alignment_example(
  rows : FixedArray[SwitchStep],
  decimal : (Double) -> String,
) -> String {
  let out = StringBuilder()
  out.write_string("time_ns,CLK,VP,VN,DEC")
  for i in 0..<rows.length() {
    let step = rows[i]
    let suffix = "," +
      decimal(step.vp) +
      "," +
      decimal(step.vn) +
      "," +
      step.decision.to_string()
    for j in [0, 1, 3, 6, 8] {
      let level = if j == 3 || j == 6 { "1" } else { "0" }
      out.write_string("\n" + (i * 10 + j).to_string() + "," + level + suffix)
    }
  }
  out.to_string()
}
