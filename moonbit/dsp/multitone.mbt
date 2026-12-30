///|
pub(all) struct TonePlan {
  count : Int32
  auto : Bool
  frequencies : FixedArray[Double]
  band : String
  low : Double
  high : Double
  radius : Int32
}

///|
pub(all) struct Band {
  lo : Int32
  hi : Int32
  w : Int32
}

///|
pub(all) struct Product {
  label : String
  kind : String
  frequency : Double
  bin : Int32
  power : Double
  mut status : String
  mut margin : Double
  mut db : Double
  mut dbc : Double
}

///|
pub(all) struct Multitone {
  lo : Int32
  hi : Int32
  w : Int32
  freq : FixedArray[Double]
  products : FixedArray[Product]
  weak : Bool
  total : Double
  noise : Double
  spurBin : Int32
  spur : Double
  sndr : Double
  sfdr : Double
  imd2 : Double
  imd3 : Double
  reference : Double
}

///|
pub fn tone_bounds(
  df : Double,
  dc : Int32,
  last : Int32,
  half : Int32,
  radius : Int32,
  p : TonePlan,
) -> Band {
  let lo = Int32::max(
    dc + 1,
    if p.band == "custom" {
      (p.low / df - 1.0e-8).ceil().to_int()
    } else {
      1
    },
  )
  let hi = match p.band {
    "fft" => last
    "custom" => (p.high / df + 1.0e-8).floor().to_int()
    _ => half
  }
  { lo, hi, w: if p.radius < 0 { radius } else { p.radius }, }
}

///|
fn find_carriers(
  power : FixedArray[Double],
  n : Int32,
  window : String,
  df : Double,
  band : Band,
  count : Int32,
) -> FixedArray[Double] {
  let found : Array[Int32] = []
  let { lo, hi, w, } = band
  let distance = Int32::max(2, 2 * w + 1)
  for _ in 0..<count {
    let mut best = -1
    for j = lo + w; j <= Int32::min(hi - w, (n - 1) / 2); j = j + 1 {
      let v = power[j]
      if v <= 1.0e-28 ||
        (best >= 0 && v <= power[best]) ||
        v < power[j - 1] ||
        (j + 1 < power.length() && v <= power[j + 1]) {
        continue
      }
      let mut separated = true
      for x in found {
        if (x - j).abs() < distance {
          separated = false
          break
        }
      }
      if separated {
        best = j
      }
    }
    if best < 0 ||
      (found.length() > 0 && power[best] < power[found[0]] * 1.0e-3) {
      break
    }
    found.push(best)
  }
  found.sort()
  FixedArray::makei(found.length(), fn(i) {
    let k = found[i]
    (k.to_double() + peak_offset(window, power, k, n)) * df
  })
}

///|
/// Keep collided products in the report but do not give them a level.
/// Compute carrier and spur budgets before masking the distortion products.
pub fn measure_tones(
  power : FixedArray[Double],
  fs : Double,
  n : Int32,
  window : String,
  band : Band,
  p : TonePlan,
) -> Result[Multitone, String] {
  let { lo, hi, w, } = band
  if n < 2 ||
    power.length() != n / 2 + 1 ||
    !fs.is_finite() ||
    fs <= 0.0 ||
    w < 0 ||
    w > 64 ||
    p.count < 1 ||
    p.count > 8 ||
    (p.band == "custom" && (p.high > fs / 2.0 || p.high <= p.low)) ||
    lo < 1 ||
    hi > n / 2 ||
    hi - lo + 1 < (2 * w + 1) * p.count + 3 {
    return Err(
      "积分范围应在 0 至 Fs/2 内，并留足载波和噪声频点。",
    )
  }
  let df = fs / n.to_double()
  let freq = if p.auto {
    find_carriers(power, n, window, df, band, p.count)
  } else {
    FixedArray::makei(Int32::min(p.frequencies.length(), p.count), fn(i) {
      p.frequencies[i]
    })
  }
  if p.auto && freq.length() != p.count {
    return Err(
      "只找到 " +
      freq.length().to_string() +
      " 条可分辨的候选载波。可改为手动指定频率、调整带宽或使用双音示例。",
    )
  }
  if freq.length() != p.count {
    return Err("请逐项输入 0 到 Fs/2 之间的载波频率。")
  }
  for i in 0..<freq.length() {
    if !(freq[i] > 0.0 && freq[i] < fs / 2.0) {
      return Err("请逐项输入 0 到 Fs/2 之间的载波频率。")
    }
    if i > 0 && freq[i] <= freq[i - 1] {
      return Err("请按频率从低到高填写互不相同的载波。")
    }
  }
  let lines : Array[Product] = []
  let nan = @double.not_a_number
  let mut collision = false
  fn line(kind : String, label : String, f : Double) -> Unit {
    let wrap = f.abs() % fs
    let frequency = Double::min(wrap, fs - wrap)
    let bin = (frequency / df + 0.5).floor().to_int()
    let mut status = if bin < lo || bin > hi {
      "带外"
    } else if bin - w < lo || bin + w > hi {
      "触及边界"
    } else {
      ""
    }
    let mut sum = 0.0
    if status == "" {
      for k in (bin - w)..<(bin + w + 1) {
        sum = sum + power[k]
      }
    }
    if bin + w >= lo && bin - w <= hi {
      for other in lines {
        if (other.bin - bin).abs() <= 2 * w {
          if kind == "F" && other.kind == "F" {
            collision = true
          }
          if status == "" {
            status = "重叠"
          }
          if other.kind != "F" && other.status == "" {
            other.status = "重叠"
          }
        }
      }
    }
    lines.push({
      kind,
      label,
      frequency,
      bin,
      status,
      power: sum,
      margin: nan,
      db: nan,
      dbc: nan,
    })
  }
  let names = FixedArray::makei(freq.length(), fn(i) {
    "F" + (i + 1).to_string()
  })
  for i in 0..<freq.length() {
    line("F", names[i], freq[i])
  }
  if collision {
    return Err(
      "载波积分区间重叠。请增加 FFT 点数或检查载波间距。",
    )
  }
  let mut maximum = 0.0
  let mut total = 0.0
  for c in lines {
    if c.status != "" {
      return Err(
        "载波或其积分区间超出所选带宽，请调整带宽或载波位置。",
      )
    }
    if c.power < 1.0e-28 {
      return Err("所选频点没有足够的载波能量。")
    }
    maximum = Double::max(maximum, c.power)
    total = total + c.power
  }
  for i in 0..<freq.length() {
    let x = freq[i]
    let u = names[i]
    for j in (i + 1)..<freq.length() {
      let y = freq[j]
      let v = names[j]
      line("IM3", "2" + u + "−" + v, 2.0 * x - y)
      line("IM3", "2" + v + "−" + u, 2.0 * y - x)
      line("IM2", v + "−" + u, y - x)
      line("IM2", v + "+" + u, y + x)
      line("IM3±", "2" + u + "+" + v, 2.0 * x + y)
      line("IM3±", "2" + v + "+" + u, 2.0 * y + x)
      for k in (j + 1)..<freq.length() {
        for s in [1.0, -1.0] {
          for q in [1.0, -1.0] {
            let label = u +
              (if s < 0.0 { "−" } else { "+" }) +
              v +
              (if q < 0.0 { "−" } else { "+" }) +
              names[k]
            line("三音", label, x + s * y + q * freq[k])
          }
        }
      }
    }
    line("H", "2" + u, 2.0 * x)
    line("H", "3" + u, 3.0 * x)
  }

  let mut noise = 0.0
  let mut spur = 0.0
  let mut spur_bin = 0
  let excluded = FixedArray::make(power.length(), false)
  fn exclude(v : Product) -> Unit {
    let lower = Int32::max(0, v.bin - w)
    let upper = Int32::min(power.length(), v.bin + w + 1)
    for k = lower; k < upper; k = k + 1 {
      excluded[k] = true
    }
  }
  for i in 0..<p.count {
    exclude(lines[i])
  }
  for k in lo..<(hi + 1) {
    if excluded[k] {
      continue
    }
    let v = power[k]
    noise = noise + v
    if (k > lo && !excluded[k - 1] && v < power[k - 1]) ||
      (k < hi && !excluded[k + 1] && v <= power[k + 1]) {
      continue
    }
    let mut sum = 0.0
    for i in Int32::max(lo, k - w)..<(Int32::min(hi, k + w) + 1) {
      if !excluded[i] {
        sum = sum + power[i]
      }
    }
    if sum > spur {
      spur = sum
      spur_bin = k
    }
  }
  for row in lines {
    exclude(row)
  }
  let width = 2 * w + 1
  let span = Int32::max(48, 3 * w)
  let mut weak = false
  let count = hi - lo + 1 - width * freq.length()
  for row in lines {
    if row.status != "" {
      continue
    }
    if row.kind == "F" {
      if row.power /
        Double::max(1.0e-30, noise * width.to_double() / count.to_double()) <
        10.0 {
        weak = true
      }
    } else {
      let bins : Array[Double] = []
      for
        k in Int32::max(lo, row.bin - span)..<(Int32::min(hi, row.bin + span) +
        1) {
        if !excluded[k] {
          bins.push(power[k])
        }
      }
      if bins.length() < 12 {
        row.status = "邻域不足"
        continue
      }
      bins.sort()
      let median = 0.5 *
        (bins[bins.length() / 2] + bins[(bins.length() - 1) / 2])
      row.margin = power_db(row.power) - power_db(median * width.to_double())
      if row.power <= 1.0e-28 || row.margin < 6.0 {
        row.status = "接近背景"
        continue
      }
    }
    if row.power > 1.0e-28 {
      row.db = power_db(row.power)
    }
    row.dbc = ratio_db(true, row.power, maximum)
  }
  fn combined(kind : String) -> Double {
    let mut sum = 0.0
    for row in lines {
      if row.kind == kind {
        if row.status != "" || row.power < 1.0e-28 {
          return nan
        }
        sum = sum + row.power
      }
    }
    ratio_db(true, sum, total)
  }
  Ok({
    lo,
    hi,
    w,
    freq,
    products: FixedArray::from_array(lines[:]),
    weak,
    total,
    noise,
    spurBin: spur_bin,
    spur,
    sndr: ratio_db(true, total, noise),
    sfdr: ratio_db(true, maximum, spur),
    imd3: combined("IM3"),
    imd2: combined("IM2"),
    reference: power_db(maximum),
  })
}

///|
/// Synthesize the deterministic dual-carrier record used by saved projects.
pub fn two_tone() -> FixedArray[Double] {
  let x = zeroes(8192)
  let random = normal(237)
  let components : FixedArray[(Int32, Double)] = [
    (1001, -8.0),
    (1123, -8.0),
    (879, -86.0),
    (1245, -86.0),
    (122, -95.0),
    (2124, -95.0),
    (2002, -98.0),
    (2246, -98.0),
  ]
  for i in 0..<8192 {
    let mut v = 1.0e-8 * random()
    for j in 0..<components.length() {
      let (k, db) = components[j]
      v = v +
        amplitude(db) *
        @math.sin(
          2.0 * @math.PI * k.to_double() * i.to_double() / 8192.0 +
          j.to_double() * 0.223,
        )
    }
    x[i] = v
  }
  x
}

///|
pub fn TonePlan::valid(self : TonePlan) -> Bool {
  fn hz(v : Double) -> Bool {
    v.is_finite() && v >= 0.0 && v <= 5.0e13
  }
  self.count >= 1 &&
  self.count <= 8 &&
  self.frequencies.length() <= 8 &&
  self.band is ("nyquist" | "fft" | "custom") &&
  hz(self.low) &&
  hz(self.high) &&
  self.radius >= -1 &&
  self.radius <= 64 &&
  self.frequencies.iter().all(hz)
}
