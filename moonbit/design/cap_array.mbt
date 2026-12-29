///|
pub(all) struct Capacitors {
  physical : FixedArray[Double]
  topN : Int32
  lsb : Int32
  transfer : FixedArray[Double]
  step : Double
  inl : FixedArray[Double]
  dnl : FixedArray[Double]
  sum : Double
  total : Double
  dmy : Double
  bridge : Double
}

///|
/// Educational charge-redistribution model. A group of m independent unit
/// capacitors has mismatch proportional to sqrt(m). Capacitances are in fF.
pub fn capacitor_array(
  bits : Int32,
  cu : Double,
  sigma : Double,
  parasitic : Double,
  topology : String,
  seed : Int32,
  trim_id : String,
  adjust : Double,
) -> Capacitors? {
  if bits < 1 || bits > 20 || cu <= 0.0 || parasitic < 0.0 {
    return None
  }
  let rng = @dsp.normal(seed)
  let n = 1 << bits
  let lsb = if topology == "split" { bits / 2 } else { 0 }
  fn sim(m : Double) -> Double {
    cu * Double::max(m * 0.01, m + m.sqrt() * rng() * sigma / 100.0)
  }
  let caps = FixedArray::makei(bits, fn(k) {
    let shift = if k >= lsb { k - lsb } else { k }
    sim((1 << shift).to_double())
  })
  let dmy = sim(1.0)
  let bridge = if lsb > 0 {
    sim((1 << lsb).to_double() / ((1 << lsb) - 1).to_double())
  } else {
    0.0
  }
  let trim = if topology == "thermo" { Int32::min(3, bits - 1) } else { 0 }
  let top = bits - trim
  let unary = FixedArray::makei((1 << trim) - 1, fn(_) {
    sim((1 << top).to_double())
  })
  if trim_id != "" {
    for k in 0..<bits {
      if trim_id == "B" + k.to_string() {
        caps[k] = caps[k] * (1.0 + adjust / 100.0)
      }
    }
    for k in 0..<unary.length() {
      if trim_id == "T" + k.to_string() {
        unary[k] = unary[k] * (1.0 + adjust / 100.0)
      }
    }
  }
  let mut low = 0.0
  for i in 0..<lsb {
    low = low + caps[i]
  }
  low = low + dmy + parasitic
  let alpha = if lsb > 0 { bridge / (bridge + low) } else { 1.0 }
  let weight = FixedArray::makei(bits, fn(i) {
    if i < lsb {
      caps[i] * alpha
    } else {
      caps[i]
    }
  })
  let physical = FixedArray::makei(top + unary.length(), fn(i) {
    if i < top {
      caps[i]
    } else {
      unary[i - top]
    }
  })
  let mut sum = 0.0
  let mut upper = 0.0
  for i in 0..<physical.length() {
    sum = sum + physical[i]
    if i >= lsb {
      upper = upper + physical[i]
    }
  }
  let total = (if lsb > 0 { low * alpha } else { dmy }) + upper + parasitic
  let transfer = @dsp.zeroes(n)
  for code in 0..<n {
    let mut v = 0.0
    for i in 0..<top {
      if (code & (1 << i)) != 0 {
        v = v + weight[i]
      }
    }
    for t in 0..<(code >> top) {
      v = v + unary[t]
    }
    transfer[code] = v / total
  }
  let step = transfer[n - 1] / (n - 1).to_double()
  let inl = @dsp.zeroes(n)
  let dnl = @dsp.zeroes(n - 1)
  for k in 0..<n {
    inl[k] = transfer[k] / step - k.to_double()
    if k < n - 1 {
      dnl[k] = (transfer[k + 1] - transfer[k]) / step - 1.0
    }
  }
  Some({
    physical,
    topN: top,
    lsb,
    transfer,
    step,
    inl,
    dnl,
    sum: sum + bridge + dmy,
    total,
    dmy,
    bridge,
  })
}

///|
/// Static DAC code search with a coherent sine at bin 823.
pub fn cdac_stream(t : FixedArray[Double], bits : Int32) -> FixedArray[Double]? {
  if bits < 1 || bits > 20 || t.length() != 1 << bits {
    return None
  }
  let samples = @dsp.zeroes(8192)
  for i in 0..<8192 {
    let x = 0.5 +
      0.48 * @math.sin(2.0 * @math.PI * 823.0 * i.to_double() / 8192.0)
    let mut code = 0
    for b = bits - 1; b >= 0; b = b - 1 {
      let trial = code + (1 << b)
      if t[trial] <= x {
        code = trial
      }
    }
    samples[i] = (code.to_double() + 0.5) * 2.0 / t.length().to_double() - 1.0
  }
  Some(samples)
}

///|
pub(all) struct ArrayLayout {
  grid : FixedArray[String]
  rows : Int32
  cols : Int32
}

///|
/// Distribute opposite half-unit pairs in bit-reversed serpentine order.
pub fn centroid(bits : Int32) -> ArrayLayout? {
  if bits < 1 || bits > 20 {
    return None
  }
  let pairs = 1 << bits
  let cols = 1 << ((bits + 2) / 2)
  let labels : Array[String] = []
  for i in 0..<bits {
    let label = "B" + i.to_string()
    for _ in 0..<(1 << i) {
      labels.push(label)
    }
  }
  labels.push("D")
  let cells = 2 * pairs
  let grid = FixedArray::make(cells, "D")
  for k in 0..<pairs {
    let mut x = if k / cols % 2 == 1 {
      k / cols * cols + cols - 1 - k % cols
    } else {
      k
    }
    let mut j = 0
    for _ in 0..<bits {
      j = 2 * j + (x & 1)
      x = x >> 1
    }
    grid[k] = labels[j]
    grid[cells - 1 - k] = labels[j]
  }
  Some({ grid, rows: cells / cols, cols, })
}

///|
pub(all) struct BinaryStep {
  trial : Int32
  code : Int32
  keep : Bool
  dac : Double
  error : Double
}

///|
pub fn binary_steps(bits : Int32, input : Double) -> FixedArray[BinaryStep] {
  if bits < 1 || bits > 30 {
    return []
  }
  let mut code = 0
  let n = (1 << bits).to_double()
  FixedArray::makei(bits, fn(i) {
    let trial = code + (1 << (bits - 1 - i))
    let dac = trial.to_double() / n
    let keep = dac <= input
    if keep {
      code = trial
    }
    { trial, code, keep, dac, error: input - dac, }
  })
}

///|
pub(all) struct IdealStep {
  vp : Double
  vn : Double
  code : Int32
  work : Double
  keep : Bool
  delta : Double
}

///|
/// Two-sided top-plate sampling. Source work is integrated over the
/// decisions only, before resetting the array.
pub fn ideal_switch(
  bits : Int32,
  input : Double,
  vref : Double,
  cu : Double,
  mcs : Bool,
) -> FixedArray[IdealStep] {
  if bits < 1 || bits > 30 {
    return []
  }
  let caps = FixedArray::makei(bits, fn(i) {
    if i == bits - 1 {
      cu
    } else {
      cu * (1 << (bits - 2 - i)).to_double()
    }
  })
  let total = cu * (1 << (bits - 1)).to_double()
  let bp = FixedArray::make(bits, if mcs { vref / 2.0 } else { vref })
  let bn = bp.copy()
  let mut vp = input * vref
  let mut vn = (1.0 - input) * vref
  let mut work = 0.0
  let mut code = 0
  fn change(bottom : FixedArray[Double], i : Int32, next : Double) -> Double {
    let dv = next - bottom[i]
    let shift = caps[i] * dv / total
    bottom[i] = next
    for k in 0..<bits {
      work = work +
        caps[k] * bottom[k] * ((if k == i { dv } else { 0.0 }) - shift)
    }
    shift
  }
  FixedArray::makei(bits, fn(i) {
    let keep = vp >= vn - 1.0e-13 * vref
    code = 2 * code + (if keep { 1 } else { 0 })
    let snapshot : IdealStep = { vp, vn, code, work, keep, delta: vp - vn, }
    if i < bits - 1 {
      vp = vp + change(bp, i, if keep { 0.0 } else { vref })
      vn = vn + change(bn, i, if keep { vref } else { 0.0 })
    }
    snapshot
  })
}
