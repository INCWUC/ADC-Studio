///|
/// Training input in target LSB and one mask per conversion. In a mask,
/// bit 0 denotes the first comparator decision, not the least-weight bit.
pub(all) struct Records {
  x : FixedArray[Double]
  masks : FixedArray[Int32]
  name : String
}

///|
#cfg(target="js")
extern "js" fn words(n : Int32) -> FixedArray[Int32] =
  #| (n) => new Uint32Array(n)

///|
#cfg(not(target="js"))
fn words(n : Int32) -> FixedArray[Int32] {
  FixedArray::make(n, 0)
}

///|
pub fn records(a : Network, n : Int32, sine : Bool) -> Records? {
  if n < 1 || n > 65536 {
    return None
  }
  let x = @dsp.zeroes(n)
  let masks = words(n)
  let levels = (1 << a.c.bits).to_double()
  for i in 0..<n {
    let fraction = if sine {
      0.5 +
      0.47 * @math.sin(2.0 * @math.PI * 823.0 * i.to_double() / n.to_double())
    } else {
      ((i * 4051 % n).to_double() + 0.5) / n.to_double()
    }
    x[i] = levels * fraction
    masks[i] = convert(a, x[i], None, None).mask
  }
  Some({
    x,
    masks,
    name: if sine {
      "独立相干正弦"
    } else {
      "均匀前台激励"
    },
  })
}

///|
/// Validate and pack a known-voltage calibration run or a decision-only
/// validation run. This function accepts only already time-aligned columns.
pub fn pack_decisions(
  a : Network,
  columns : FixedArray[FixedArray[Double]],
  vin : FixedArray[Double]?,
  name : String,
) -> Result[Records, String] {
  if columns.length() != a.n || columns.length() == 0 {
    return Err("缺少判决列。")
  }
  let n = columns[0].length()
  if n < 64 || n > 65536 {
    return Err("校准文件需要 64–65,536 行。")
  }
  if columns.iter().any(fn(row) { row.length() != n }) {
    return Err("各列长度必须一致。")
  }
  if vin is Some(v) && v.length() != n {
    return Err("各列长度必须一致。")
  }
  let levels = (1 << a.c.bits).to_double()
  let x = @dsp.zeroes(n)
  let masks = words(n)
  for j in 0..<n {
    if vin is Some(v) {
      x[j] = levels * v[j] / a.c.vref
      if !(x[j] >= 0.0 && x[j] <= levels) {
        return Err(
          "第 " + (j + 1).to_string() + " 行 VIN 超出 0 至 Vref。",
        )
      }
    }
    for i in 0..<a.n {
      let b = columns[i][j]
      if b == 1.0 {
        masks[j] = masks[j] | (1 << i)
      } else if b != 0.0 {
        return Err("D" + (i + 1).to_string() + " 必须是判决值 0 或 1。")
      }
    }
  }
  Ok({ name, x, masks, })
}

///|
/// Column-oriented Householder QR, including an intercept. For gain-only
/// fitting the second column is the nominal reconstructed sum. Reject an
/// unexcited or dependent column; do not solve the normal equations.
pub fn solve(a : Network, r : Records) -> Coefficients? {
  let gain = a.c.fit == "gain"
  let cols = if gain { 2 } else { a.n + 1 }
  let m = r.x.length()
  if m < cols || m > 65536 || m != r.masks.length() {
    return None
  }
  let raw : Coefficients = { weights: a.c.weights, bias: 0.0, }
  let data = FixedArray::makei(cols, fn(i) {
    let column = @dsp.zeroes(m)
    for j in 0..<m {
      let v = r.masks[j]
      column[j] = if i == 0 {
        1.0
      } else if gain {
        reconstruct(v, raw)
      } else {
        ((v >> (i - 1)) & 1).to_double()
      }
    }
    column
  })
  let y = @dsp.zeroes(m)
  for j in 0..<m {
    if !r.x[j].is_finite() {
      return None
    }
    y[j] = r.x[j] - 0.5
  }
  for i in 0..<cols {
    let v = data[i]
    let mut norm = 0.0
    for j in i..<m {
      norm = norm + v[j] * v[j]
    }
    if norm < 1.0e-14 * m.to_double() {
      return None
    }
    let diag = if v[i] >= 0.0 { -norm.sqrt() } else { norm.sqrt() }
    v[i] = v[i] - diag
    let factor = 1.0 / (norm + (v[i] + diag).abs() * diag.abs())
    for k in (i + 1)..<(cols + 1) {
      let col = if k == cols { y } else { data[k] }
      let mut dot = 0.0
      for j in i..<m {
        dot = dot + v[j] * col[j]
      }
      dot = dot * factor
      for j in i..<m {
        col[j] = col[j] - dot * v[j]
      }
    }
    v[i] = diag
  }
  let out = FixedArray::make(cols, 0.0)
  for i = cols - 1; i >= 0; i = i - 1 {
    let mut v = y[i]
    for j in (i + 1)..<cols {
      v = v - out[j] * data[j][i]
    }
    out[i] = v / data[i][i]
  }
  let weights = FixedArray::makei(a.n, fn(i) {
    if gain {
      a.c.weights[i] * out[1]
    } else {
      out[i + 1]
    }
  })
  Some({ weights, bias: out[0], })
}

///|
/// LMS uses signed features to reduce correlation with the bias column.
/// Check rank first, matching the v0.8.0 calibration acceptance rule.
pub fn calibrate(a : Network, r : Records) -> Coefficients? {
  if a.c.fit == "manual" {
    return Some(a.c.correction)
  }
  guard solve(a, r) is Some(ls) else { return None }
  if a.c.fit != "lms" {
    return Some(ls)
  }
  let weights = FixedArray::makei(a.n, fn(i) { a.c.weights[i] / 2.0 })
  let mut b = sum(weights, 0)
  for _ in 0..<a.c.epochs {
    for j in 0..<r.x.length() {
      let mask = r.masks[j]
      let mut pred = b
      for k in 0..<a.n {
        pred = pred +
          (if (mask & (1 << k)) != 0 { weights[k] } else { -weights[k] })
      }
      let update = a.c.rate * (r.x[j] - 0.5 - pred) / (a.n + 1).to_double()
      for k in 0..<a.n {
        weights[k] = weights[k] +
          (if (mask & (1 << k)) != 0 { update } else { -update })
      }
      b = b + update
    }
  }
  Some({
    weights: FixedArray::makei(a.n, fn(i) { 2.0 * weights[i] }),
    bias: b - sum(weights, 0),
  })
}

///|
pub fn rms(r : Records, c : Coefficients) -> Double {
  if r.x.length() == 0 || r.x.length() != r.masks.length() {
    return @double.not_a_number
  }
  let mut e = 0.0
  for i in 0..<r.x.length() {
    let dx = r.x[i] - 0.5 - reconstruct(r.masks[i], c)
    e = e + dx * dx
  }
  (e / r.x.length().to_double()).sqrt()
}

///|
pub fn reconstruct_samples(
  a : Network,
  r : Records,
  c : Coefficients,
) -> FixedArray[Double] {
  let levels = 1 << a.c.bits
  let samples = @dsp.zeroes(r.masks.length())
  for i in 0..<samples.length() {
    samples[i] = 2.0 *
      quantize(reconstruct(r.masks[i], c), levels).to_double() /
      levels.to_double() -
      1.0
  }
  samples
}
