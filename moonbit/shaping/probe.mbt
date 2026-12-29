///|
pub(all) struct Landmarks {
  peak : Int32
  fault : Int32
}

///|
/// The first equal maximum wins. A flag may mark comparator overload,
/// state saturation or digital clipping. Index -1 denotes no fault.
pub fn LoopRun::landmarks(run : LoopRun) -> Landmarks {
  let mut peak = -1
  let mut fault = -1
  let count = Int32::min(run.residue.length(), run.flags.length())
  for j in 0..<count {
    if peak < 0 || run.residue[j].abs() > run.residue[peak].abs() {
      peak = j
    }
    if fault < 0 && run.flags[j] != 0 {
      fault = j
    }
  }
  { peak, fault, }
}

///|
pub(all) struct Probe {
  index : Int32
  input : Double
  code : Double
  steps : FixedArray[@sar.Step]
  margins : FixedArray[Double]
}

///|
/// Reconstruct the comparison log without drawing a new independent
/// noise realization. Digital correction must not enter the analog path.
pub fn LoopRun::probe(
  run : LoopRun,
  p : LoopConfig,
  a : @sar.Network,
  index : Int32,
) -> Probe? {
  if index < 0 ||
    index >= p.n ||
    index >= run.samples.length() ||
    index >= run.input.length() ||
    index >= run.ef.length() ||
    index >= run.ci.length() ||
    a.n != a.shift.length() {
    return None
  }
  let input = run.input[index] + run.ef[index] + run.ci[index]
  let code = (run.samples[index] + 1.0) * (1 << a.c.bits).to_double() / 2.0 -
    0.5
  let steps = replay(p, a, index, input)
  let margins = FixedArray::makei(steps.length(), fn(k) {
    let row = steps[k]
    input + a.c.offset + row.noise - row.settled - a.shift[k]
  })
  Some({ index, input, code, steps, margins, })
}

///|
/// Evaluate a normalized-frequency response on a fixed log grid with
/// both endpoints included. Linear power is floored at -180 dB for display.
pub fn Transfer::magnitude(self : Transfer) -> FixedArray[Double] {
  let top = @math.log10(0.5)
  let data = @dsp.zeroes(1025)
  for k in 0..<=1024 {
    let f = @math.pow(10.0, -5.0 + (top + 5.0) * k.to_double() / 1024.0)
    data[k] = Double::max(
      -180.0,
      @dsp.power_db(loop_power(self.numerator, self.denominator, f)),
    )
  }
  data
}
