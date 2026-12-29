///|
/// Digital weights and comparator offsets are in target LSB. Capacitance is
/// in fF, voltage in V, sampling speed in MS/s and timing in ns.
pub(all) struct Config {
  bits : Int32
  weights : FixedArray[Double]
  trim : FixedArray[Double]
  sections : Int32
  cu : Double
  dummy : Double
  density : Double
  top : Double
  bridgePar : Double
  bottom : Double
  sigma : Double
  seed : Int32
  vref : Double
  fs : Double
  input : Double
  tau : Double
  time : Double
  offset : Double
  strategy : String
  pattern : FixedArray[String]
  centered : Bool
  runs : Int32
  dLimit : Double
  iLimit : Double
  fit : String
  rate : Double
  epochs : Int32
  correction : Coefficients
}

///|
pub(all) struct Coefficients {
  weights : FixedArray[Double]
  bias : Double
}

///|
pub(all) struct ArraySide {
  caps : FixedArray[Double]
  dummy : Double
  bridges : FixedArray[Double]
  inv : FixedArray[FixedArray[Double]]
  mat : FixedArray[FixedArray[Double]]
  weights : FixedArray[Double]
  total : Double
}

///|
pub(all) struct Network {
  c : Config
  n : Int32
  group : FixedArray[Int32]
  units : FixedArray[Double]
  p : ArraySide
  m : ArraySide
  actual : FixedArray[Double]
  area : Double
  decay : Double
  shift : FixedArray[Double]
}

///|
/// Split the current largest weight into a 3:1 approximation for each
/// extra decision. Preserve the full-scale sum and descending order.
pub fn weights(bits : Int32, extra : Int32) -> FixedArray[Double] {
  if bits < 4 || bits > 14 || extra < 0 || extra > 4 {
    return []
  }
  let w = Array::makei(bits, fn(i) { (1 << (bits - 1 - i)).to_double() })
  for _ in 0..<extra {
    let x = w.remove(0)
    let piece = Double::max(1.0, (x / 4.0).floor())
    w.push(x - piece)
    w.push(piece)
    w.sort_by(fn(x, y) { y.compare(x) })
  }
  FixedArray::from_array(w[:])
}

///|
pub fn default_config() -> Config {
  let w = weights(10, 2)
  let n = w.length()
  let trim = FixedArray::make(n, 0.0)
  trim[0] = 0.3
  {
    bits: 10,
    weights: w,
    trim,
    sections: 1,
    cu: 2.0,
    dummy: 1.0,
    density: 2.0,
    top: 0.0,
    bridgePar: 0.0,
    bottom: 2.0,
    sigma: 2.0,
    seed: 41,
    vref: 1.2,
    fs: 10.0,
    input: 0.683,
    tau: 0.12,
    time: 1.4,
    offset: 0.0,
    strategy: "mcs",
    pattern: FixedArray::makei(n, fn(i) {
      if i % 2 == 0 {
        "mcs"
      } else {
        "mono"
      }
    }),
    centered: false,
    runs: 64,
    dLimit: 1.0,
    iLimit: 2.0,
    fit: "ls",
    rate: 0.12,
    epochs: 10,
    correction: { bias: 0.0, weights: w.copy(), },
  }
}

///|
pub fn Coefficients::valid(self : Coefficients, n : Int32) -> Bool {
  self.weights.length() == n &&
  self.bias.abs() <= 1.0e6 &&
  self.weights.iter().all(fn(v) { v.abs() <= 1.0e6 })
}

///|
pub fn Config::valid(c : Config) -> Bool {
  c.issue() == ""
}

///|
pub fn Config::issue(c : Config) -> String {
  let shape = "目标 4–14 bit，比较次数为位宽至位宽 + 4。各位权需在 0.001 与满量程之间。"
  let n = c.weights.length()
  fn in_range(x : Double, lo : Double, hi : Double) -> Bool {
    x >= lo && x <= hi
  }
  if c.bits < 4 || c.bits > 14 || n < c.bits || n > c.bits + 4 {
    return shape
  }
  let levels = (1 << c.bits).to_double()
  if !c.weights.iter().all(fn(x) { in_range(x, 0.001, levels) }) {
    return shape
  }
  if !(c.trim.length() == n &&
    c.trim.iter().all(fn(x) { in_range(x, -90.0, 100.0) }) &&
    c.pattern.length() == n &&
    c.pattern
    .iter()
    .all(fn(s) { s is ("mcs" | "mono" | "up" | "hold" | "split") }) &&
    c.strategy is ("conventional" | "vcm" | "mcs" | "mono" | "split" | "custom") &&
    c.correction.valid(n) &&
    c.fit is ("ls" | "lms" | "gain" | "manual")) {
    return "请核对 SAR 各位配置和校准系数。"
  }
  if !(c.sections >= 1 &&
    c.sections <= 3 &&
    in_range(c.cu, 0.01, 10000.0) &&
    in_range(c.dummy, 0.001, 10000.0) &&
    in_range(c.density, 0.01, 10000.0) &&
    in_range(c.top, 0.0, 100000.0) &&
    in_range(c.bridgePar, 0.0, 100000.0) &&
    in_range(c.bottom, 0.0, 100.0) &&
    in_range(c.sigma, 0.0, 30.0) &&
    c.seed >= 1 &&
    c.seed <= 100000000 &&
    in_range(c.vref, 0.01, 20.0) &&
    in_range(c.fs, 0.001, 100000.0) &&
    in_range(c.input, 0.0, 1.0) &&
    in_range(c.tau, 0.0, 10000.0) &&
    in_range(c.time, 0.001, 100000.0) &&
    in_range(c.offset, -100.0, 100.0) &&
    c.runs >= 1 &&
    c.runs <= 1024 &&
    in_range(c.dLimit, 0.001, 100000.0) &&
    in_range(c.iLimit, 0.001, 100000.0) &&
    in_range(c.rate, 0.0001, 1.9) &&
    c.epochs >= 1 &&
    c.epochs <= 100) {
    return "SAR 参数超出范围。"
  }
  ""
}

///|
fn sum(xs : FixedArray[Double], start : Int32) -> Double {
  let mut acc = 0.0
  for j in start..<xs.length() {
    acc = acc + xs[j]
  }
  acc
}

///|
/// The grounded, positive capacitance matrix has at most three nodes.
/// Invert it once to obtain the nodal response in volts per injected fC.
fn response(
  input : FixedArray[FixedArray[Double]],
) -> FixedArray[FixedArray[Double]] {
  let n = input.length()
  let a = FixedArray::makei(n, fn(i) {
    FixedArray::makei(2 * n, fn(j) {
      if j < n {
        input[i][j]
      } else if j == i + n {
        1.0
      } else {
        0.0
      }
    })
  })
  for k in 0..<n {
    let diag = a[k][k]
    for j in 0..<(2 * n) {
      a[k][j] = a[k][j] / diag
    }
    for i in 0..<n {
      if i == k {
        continue
      }
      let ratio = a[i][k]
      for j in 0..<(2 * n) {
        a[i][j] = a[i][j] - ratio * a[k][j]
      }
    }
  }
  FixedArray::makei(n, fn(i) { FixedArray::makei(n, fn(j) { a[i][n + j] }) })
}

///|
/// Construct both sides with independent unit mismatch. Draw order is
/// part of the existing Monte Carlo seed convention.
pub fn build(c : Config, seed : Int32) -> Network? {
  if !c.valid() {
    return None
  }
  let n = c.weights.length()
  let g = c.sections
  let levels = (1 << c.bits).to_double()
  let rng = @dsp.normal(seed * -1640531535)
  for _ in 0..<8 {
    ignore(rng())
  }
  let cuts = FixedArray::makei(g, fn(j) { ((j + 1) * n + g - 1) / g })
  let group = FixedArray::makei(n, fn(i) { i * g / n })
  let factor = FixedArray::makei(g, fn(j) { (1 << (n - cuts[j])).to_double() })
  let units = FixedArray::makei(n, fn(i) { c.weights[i] / factor[group[i]] })
  let sizes = FixedArray::makei(g - 1, fn(i) {
    (sum(c.weights, cuts[i]) + 1.0) / (factor[i] - factor[i + 1])
  })
  fn draw(u : Double) -> Double {
    c.cu * Double::max(u * 0.01, u + rng() * u.sqrt() * c.sigma / 100.0)
  }
  fn side() -> ArraySide {
    let caps = FixedArray::makei(n, fn(i) {
      draw(units[i]) * (1.0 + c.trim[i] / 100.0)
    })
    let bridges = FixedArray::makei(g - 1, fn(i) { draw(sizes[i]) })
    let dummy = draw(c.dummy)
    let mat = FixedArray::makei(g, fn(i) {
      FixedArray::makei(g, fn(j) {
        if i != j {
          0.0
        } else if i == 0 {
          c.top
        } else {
          c.bridgePar
        }
      })
    })
    mat[g - 1][g - 1] = mat[g - 1][g - 1] + dummy
    for i in 0..<n {
      let k = group[i]
      mat[k][k] = mat[k][k] + caps[i]
    }
    for i in 0..<(g - 1) {
      let v = bridges[i]
      mat[i][i] = mat[i][i] + v
      mat[i + 1][i + 1] = mat[i + 1][i + 1] + v
      mat[i][i + 1] = mat[i][i + 1] - v
      mat[i + 1][i] = mat[i + 1][i] - v
    }
    let inv = response(mat)
    let weights = FixedArray::makei(n, fn(i) {
      levels * caps[i] * inv[0][group[i]]
    })
    {
      caps,
      dummy,
      bridges,
      inv,
      mat,
      weights,
      total: sum(caps, 0) + sum(bridges, 0) + dummy,
    }
  }
  let p = side()
  let m = side()
  let actual = FixedArray::makei(n, fn(i) {
    (p.weights[i] + m.weights[i]) / 2.0
  })
  let decay = if c.tau > 0.0 { @math.exp(-c.time / c.tau) } else { 0.0 }
  let shift = FixedArray::makei(n, fn(i) {
    if c.centered {
      Double::max(0.0, sum(c.weights, i + 1) + 1.0 - c.weights[i]) / 2.0
    } else {
      0.0
    }
  })
  Some({
    c,
    n,
    group,
    units,
    p,
    m,
    actual,
    area: (p.total + m.total) / c.density,
    decay,
    shift,
  })
}
