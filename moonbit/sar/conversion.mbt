///|
pub(all) struct Step {
  noise : Double
  trial : Double
  settled : Double
  decision : Int32
  dac : Double
  residual : Double
  digital : Double
}

///|
pub(all) struct Conversion {
  mask : Int32
  word : Double
  code : Int32
  dac : Double
  residual : Double
}

///|
/// Nearest output code with hard clipping at the ADC rails.
pub fn quantize(value : Double, levels : Int32) -> Int32 {
  if value <= 0.0 {
    0
  } else if value >= levels.to_double() - 1.0 {
    levels - 1
  } else {
    (value + 0.5).floor().to_int()
  }
}

///|
/// Conversion input is measured in design LSB. Draw independent noise at
/// the comparator, without feeding comparator noise back into DAC memory.
pub fn convert(
  a : Network,
  input : Double,
  record : ((Step) -> Unit)?,
  noise_source : (() -> Double)?,
) -> Conversion {
  let mut dac = 0.0
  let mut prev = 0.0
  let mut word = 0.0
  let mut mask = 0
  for i in 0..<a.n {
    let trial = dac + a.actual[i]
    let settled = trial + (prev - trial) * a.decay
    let noise = match noise_source {
      Some(f) => f()
      None => 0.0
    }
    let yes = input + a.c.offset + noise >= settled + a.shift[i] - 1.0e-10
    if yes {
      dac = trial
      word = word + a.c.weights[i]
      mask = mask | (1 << i)
    }
    prev = settled
    if record is Some(f) {
      f({
        noise,
        trial,
        settled,
        decision: if yes {
          1
        } else {
          0
        },
        dac,
        residual: input - dac,
        digital: word,
      })
    }
  }
  {
    mask,
    word,
    code: quantize(word, 1 << a.c.bits),
    dac,
    residual: input - dac,
  }
}

///|
pub fn reconstruct(mask : Int32, c : Coefficients) -> Double {
  let mut v = c.bias
  for i in 0..<c.weights.length() {
    if (mask & (1 << i)) != 0 {
      v = v + c.weights[i]
    }
  }
  v
}

///|
pub(all) struct Transfer {
  width : FixedArray[Double]
  dnl : FixedArray[Double]
  inl : FixedArray[Double]
  missing : Int32
  dPeak : Double
  iPeak : Double
  reversals : Int32
}

///|
/// Visit the exact decision intervals of a deterministic comparator from
/// low to high. A reversed branch invalidates transition-based INL.
pub fn transfer(a : Network, coef : Coefficients) -> Transfer? {
  if !coef.valid(a.n) {
    return None
  }
  let levels = 1 << a.c.bits
  let width = @dsp.zeroes(levels)
  let mut last = -1
  let mut reversals = 0
  fn visit(
    i : Int32,
    lo : Double,
    hi : Double,
    dac : Double,
    prev : Double,
    word : Double,
  ) -> Unit {
    if hi - lo < 1.0e-11 {
      return
    }
    if i == a.n {
      let code = quantize(word, levels)
      width[code] = width[code] + (hi - lo)
      if code < last {
        reversals = reversals + 1
      }
      last = code
      return
    }
    let trial = dac + a.actual[i]
    let level = trial + (prev - trial) * a.decay
    let split = Double::min(
      hi,
      Double::max(lo, level + a.shift[i] - a.c.offset),
    )
    if split > lo {
      visit(i + 1, lo, split, dac, level, word)
    }
    if split < hi {
      visit(i + 1, split, hi, trial, level, word + coef.weights[i])
    }
  }
  visit(0, 0.0, levels.to_double(), 0.0, 0.0, coef.bias)
  let dnl = @dsp.zeroes(levels)
  let inl = @dsp.zeroes(levels)
  let mut missing = 0
  let mut d_peak = 0.0
  let mut i_peak = 0.0
  let mut running = 0.0
  for i in 0..<levels {
    if width[i] < 1.0e-9 {
      missing = missing + 1
    }
    dnl[i] = width[i] - 1.0
    inl[i] = running
    running = running + dnl[i]
    d_peak = Double::max(d_peak, dnl[i].abs())
    i_peak = Double::max(i_peak, inl[i].abs())
  }
  Some({
    width,
    dnl,
    inl,
    missing,
    dPeak: d_peak,
    iPeak: if reversals > 0 {
      @double.not_a_number
    } else {
      i_peak
    },
    reversals,
  })
}

///|
pub(all) struct BudgetRow {
  nominal : Double
  overlap : Double
  tail : Double
  step : Double
  early : Double
  late : Double
  bound : Double
  margin : Double
  required : Double
}

///|
pub(all) struct Redundancy {
  rows : FixedArray[BudgetRow]
  integer : Bool
  gaps : FixedArray[Int32]
}

///|
/// Integer subset sums describe code reachability. Decimal weights retain
/// the real-valued overlap budget without inventing integer reachability.
pub fn redundancy(a : Network) -> Redundancy {
  let c = a.c
  let levels = 1 << c.bits
  let integer = c.weights.iter().all(fn(x) { x.floor() == x })
  let gaps : Array[Int32] = []
  if integer {
    let reachable = FixedArray::make(levels, false)
    reachable[0] = true
    for w in c.weights {
      let weight = w.to_int()
      for k = levels - 1; k >= weight; k = k - 1 {
        reachable[k] = reachable[k] || reachable[k - weight]
      }
    }
    if sum(c.weights, 0) >= (levels - 1).to_double() {
      reachable[levels - 1] = true
    }
    for i in 0..<levels {
      if !reachable[i] {
        gaps.push(i)
      }
    }
  }
  let mut previous = 0.0
  let rows : FixedArray[BudgetRow] = FixedArray::makei(a.n, fn(i) {
    let w = a.actual[i]
    let tail = sum(a.actual, i + 1)
    let overlap = tail + 1.0 - w
    let nominal = sum(c.weights, i + 1) + 1.0 - c.weights[i]
    let step = if i == 0 {
      w
    } else {
      Double::max(w, (a.actual[i - 1] - w).abs())
    }
    let early = a.shift[i] + 0.5
    let late = overlap - a.shift[i] + 0.5
    let budget = Double::min(early - c.offset, late + c.offset)
    let jump = step + previous
    previous = jump * a.decay
    {
      nominal,
      overlap,
      tail,
      step,
      early,
      late,
      bound: previous,
      margin: budget - previous,
      required: if budget <= 0.0 {
        @double.not_a_number
      } else {
        c.tau * Double::max(0.0, @math.ln(jump / budget))
      },
    }
  })
  { rows, integer, gaps: FixedArray::from_array(gaps[:]), }
}

///|
pub(all) struct Trial {
  seed : Int32
  dnl : Double
  inl : Double
  missing : Int32
  reversals : Int32
  pass : Bool
}

///|
pub fn yield_trial(c : Config, index : Int32) -> Trial? {
  if index < 0 || index >= 1024 {
    return None
  }
  let seed = (c.seed - 1 + index) % 100000000 + 1
  guard build(c, seed) is Some(network) else { return None }
  guard transfer(network, { weights: c.weights, bias: 0.0, }) is Some(t) else {
    return None
  }
  Some({
    seed,
    dnl: t.dPeak,
    inl: t.iPeak,
    missing: t.missing,
    reversals: t.reversals,
    pass: t.missing == 0 &&
    t.reversals == 0 &&
    t.dPeak < c.dLimit &&
    t.iPeak < c.iLimit,
  })
}

///|
pub(all) struct Stream {
  samples : FixedArray[Double]
  residual : FixedArray[Double]
}

///|
pub fn sine_record(a : Network, n : Int32) -> Stream? {
  if n < 1 || n > 2097152 {
    return None
  }
  let levels = (1 << a.c.bits).to_double()
  let samples = @dsp.zeroes(n)
  let residual = @dsp.zeroes(n)
  for j in 0..<n {
    let x = levels *
      (
        0.5 +
        0.47 * @math.sin(2.0 * @math.PI * 823.0 * j.to_double() / n.to_double())
      )
    let v = convert(a, x, None, None)
    samples[j] = 2.0 * v.code.to_double() / levels - 1.0
    residual[j] = v.residual * a.c.vref / levels
  }
  Some({ samples, residual, })
}
