///|
/// A comparison session contains up to six snapshots. Keep independent
/// source data immutable and retain the active slot across edits.
pub(all) struct Comparison[T] {
  points : FixedArray[T]
  reference : Int32
}

///|
pub fn[T] Comparison::new(
  points : FixedArray[T],
  reference : Int32,
) -> Comparison[T]? {
  if points.length() > 6 ||
    reference < 0 ||
    reference >= Int32::max(1, points.length()) {
    return None
  }
  Some({ points, reference, })
}

///|
pub fn[T] Comparison::select(
  self : Comparison[T],
  index : Int32,
) -> Comparison[T]? {
  if index < 0 || index >= self.points.length() {
    return None
  }
  Some({ ..self, reference: index, })
}

///|
pub fn[T] Comparison::append(
  self : Comparison[T],
  added : FixedArray[T],
  focus : Int32?,
) -> Comparison[T]? {
  let n = self.points.length()
  let count = added.length()
  if count == 0 || n + count > 6 {
    return None
  }
  let reference = match focus {
    None => self.reference
    Some(i) => if i < 0 || i >= count { return None } else { n + i }
  }
  let points = FixedArray::makei(n + count, fn(i) {
    if i < n {
      self.points[i]
    } else {
      added[i - n]
    }
  })
  Some({ points, reference, })
}

///|
/// Removing the reference selects its successor, or its predecessor
/// when the removed point was last. The empty collection has reference 0.
pub fn[T] Comparison::edit(
  self : Comparison[T],
  index : Int32,
  item : T?,
) -> Comparison[T]? {
  let n = self.points.length()
  if index < 0 || index >= n {
    return None
  }
  match item {
    Some(v) => {
      let copy = self.points.copy()
      copy[index] = v
      Some({ ..self, points: copy, })
    }
    None => {
      let points = FixedArray::makei(n - 1, fn(i) {
        self.points[if i < index { i } else { i + 1 }]
      })
      let prior = self.reference
      let reference = if n == 1 {
        0
      } else if index < prior || prior == n - 1 {
        prior - 1
      } else {
        prior
      }
      Some({ points, reference, })
    }
  }
}

///|
pub fn design_issue(
  name : String,
  fs : Double,
  bw : Double,
  sndr : Double,
  power : Double?,
) -> String {
  if name.trim() == "" ||
    name.length() > 32 ||
    name
    .iter()
    .any(fn(c) {
      let k = c.to_int()
      k < 32 || k == 127 || k == 65534 || k == 65535
    }) {
    return "请填写 1 到 32 个字符的设计名称。"
  }
  if !fs.is_finite() || fs <= 0.0 {
    return "采样率需要大于零。"
  }
  if !bw.is_finite() || bw <= 0.0 {
    return "信号带宽需要大于零。"
  }
  if bw > fs / 2.0 * (1.0 + 1.0e-12) {
    return "信号带宽不能超过采样率的一半。"
  }
  if !sndr.is_finite() {
    return "请填写有效的 SNDR。"
  }
  if power is Some(p) && (!p.is_finite() || p <= 0.0) {
    return "功耗需要大于零，未知时可留空。"
  }
  if bw < 1.0e-9 ||
    fs > 1.0e15 ||
    sndr.abs() > 1000.0 ||
    (power is Some(p) && (p < 1.0e-18 || p > 1.0e9)) {
    return "数值超出绘图范围，请核对单位。"
  }
  ""
}
