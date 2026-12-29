///|
pub(all) struct Trace {
  label : String
  df : Double
  fs : Double
  osr : Double
  spectrum : FixedArray[Double]
  tones : FixedArray[@dsp.Tone]
  spur : Int32
  correction : Double
  color : String
}

///|
pub(all) struct Style {
  width : Double
  height : Double
  font : Double
  line : Double
  mono : Bool
  grid : Bool
  marks : Bool
  zoom : Bool
  left : Double
  right : Double
  low : Double
  high : Double
  zoomEnd : Double
  psd : Bool
  log : Bool
}

///|
pub fn initial_style(fs : Double, osr : Double) -> Style {
  {
    width: 88.9,
    height: 60,
    font: 8,
    line: 0.48,
    mono: false,
    grid: true,
    marks: true,
    zoom: false,
    left: 0,
    right: fs / 2.0,
    low: -160,
    high: 0,
    zoomEnd: if osr > 1.0 {
      fs / 2.0 / osr
    } else {
      fs / 20.0
    },
    psd: false,
    log: false,
  }
}

///|
pub fn chart_issue(fs : Double, df : Double, o : Style) -> String {
  for
    x in [
      o.left,
      o.right,
      o.low,
      o.high,
      o.zoomEnd,
      o.width,
      o.height,
      o.font,
      o.line,
    ] {
    if !x.is_finite() {
      return "请输入有限数值。"
    }
  }
  if o.low >= o.high || o.high - o.low < 5.0 {
    return "纵轴上限需比下限至少高 5 dB。"
  }
  if o.left < 0.0 ||
    o.right > fs * 0.500000001 ||
    o.right - o.left < df * 1.99999 {
    return "横轴范围需在 0 到 Fs/2 内，且至少覆盖 2 个频点间隔。"
  }
  if o.zoom && (o.zoomEnd < df * 2.0 || o.zoomEnd >= o.right || o.left > 0.0) {
    return "局部放大从 0 Hz 开始，截止频率需位于主图内且至少覆盖 2 个频点间隔。"
  }
  if o.width < 70.0 ||
    o.height < 42.0 ||
    o.width > 220.0 ||
    o.height > 160.0 ||
    o.line <= 0.0 ||
    o.font < 6.0 ||
    o.font > 14.0 {
    return "请检查图幅、字号与线宽。"
  }
  ""
}

///|
/// Publication axes choose a tick spacing no smaller than the requested
/// separation. Interactive preview charts have a different density rule.
fn ticks(low : Double, high : Double, count : Int32) -> Array[Double] {
  let step = (high - low) / count.to_double()
  let scale = @math.pow(10.0, @math.log10(step).floor())
  let mut spacing = 10.0 * scale
  for k in [1.0, 2.0, 2.5, 5.0, 10.0] {
    if k * scale >= step {
      spacing = k * scale
      break
    }
  }
  let marks : Array[Double] = []
  let mut k = (low / spacing - 1.0e-9).ceil()
  while k <= high / spacing + 1.0e-9 && marks.length() < 16 {
    marks.push(k * spacing)
    k += 1.0
  }
  marks
}

///|
fn axis_marks(
  lo : Double,
  hi : Double,
  unit : Double,
  target : Int32,
  log : Bool,
) -> Array[Double] {
  if log && hi / lo >= 10.0 {
    let first = @math.log10(lo).ceil()
    let last = @math.log10(hi).floor()
    let step = Double::max(
      1.0,
      ((last - first + 1.0) / target.to_double()).ceil(),
    )
    let count = ((last - first) / step).floor().to_int() + 1
    return Array::makei(count, fn(i) {
      @math.pow(10.0, first + i.to_double() * step)
    })
  }
  ticks(lo / unit, hi / unit, target).map(fn(t) { t * unit })
}

///|
fn clamp(x : Double, lo : Double, hi : Double) -> Double {
  Double::min(hi, Double::max(lo, x))
}

///|
priv struct Panel {
  page : Scene
  style : Style
  left : Double
  right : Double
  top : Double
  bottom : Double
  lower : Double
  upper : Double
  x : (Double) -> Double
  y : (Double) -> Double
}

///|
/// Reduce each trace independently at five buckets per output point.
/// Emit low and high in bin order. Only the vector display is reduced.
fn Panel::trace(
  panel : Panel,
  t : Trace,
  color : String,
  dash : String,
) -> Unit {
  if !(t.df > 0.0) || !t.df.is_finite() {
    return
  }
  let first = Int32::max(1, (panel.lower / t.df - 1.0e-8).ceil().to_int())
  let last = Int32::min(
    t.spectrum.length() - 1,
    (panel.upper / t.df + 1.0e-8).floor().to_int(),
  )
  let pts : Array[FixedArray[Double]] = []
  let correction = if panel.style.psd { t.correction } else { 0.0 }
  fn push(i : Int32) -> Unit {
    pts.push([
      (panel.x)(i.to_double() * t.df),
      (panel.y)(t.spectrum[i] - correction),
    ])
  }
  let mut bucket = -1
  let mut mn = first
  let mut mx = first
  fn flush() -> Unit {
    push(Int32::min(mn, mx))
    if mn != mx {
      push(Int32::max(mn, mx))
    }
  }
  for i in first..<=last {
    let pixel = (((panel.x)(i.to_double() * t.df) - panel.left) * 5.0)
      .floor()
      .to_int()
    if pixel != bucket {
      if bucket != -1 {
        flush()
      }
      bucket = pixel
      mn = i
      mx = i
    }
    if t.spectrum[i] < t.spectrum[mn] {
      mn = i
    }
    if t.spectrum[i] > t.spectrum[mx] {
      mx = i
    }
  }
  if bucket != -1 {
    flush()
  }
  if pts.length() > 1 {
    panel.page.path(
      FixedArray::from_array(pts[:]),
      color~,
      weight=panel.style.line,
      dash~,
    )
  }
}

///|
/// Coalesce harmonic and spur labels at the same bin. Reserve room for
/// all labels to the right before deciding each leader's starting point.
fn Panel::annotate(panel : Panel, a : Trace) -> Unit {
  let labels : Map[Int32, String] = Map([])
  let font = panel.style.font
  let correction = if panel.style.psd { a.correction } else { 0.0 }
  for i in 0..<Int32::min(3, a.tones.length()) {
    let t = a.tones[i]
    if !t.empty && !t.overlap && !t.edge {
      labels[t.bin] = if t.order == 1 {
        "F1"
      } else {
        "HD" + t.order.to_string()
      }
    }
  }
  if a.spur > 0 {
    labels[a.spur] = match labels.get(a.spur) {
      Some(s) => s + "/Spur"
      None => "Spur"
    }
  }
  let targets : Array[Int32] = []
  for k in labels.keys() {
    let freq = k.to_double() * a.df
    if k >= 0 &&
      k < a.spectrum.length() &&
      freq >= panel.lower &&
      freq <= panel.upper &&
      a.spectrum[k] - correction >= panel.style.low {
      targets.push(k)
    }
  }
  if targets.is_empty() {
    return
  }
  targets.sort()
  let widths = targets.map(fn(k) {
    font * (0.55 + labels.get_or_default(k, "").length().to_double() * 0.48)
  })
  fn remaining(i : Int32) -> Double {
    let mut sum = 0.0
    for j in i..<widths.length() {
      sum += widths[j]
    }
    sum
  }
  let size = Double::min(1.0, (panel.right - panel.left) / remaining(0))
  let mut last = panel.left
  for i in 0..<targets.length() {
    let k = targets[i]
    let x = (panel.x)(k.to_double() * a.df)
    let y = (panel.y)(a.spectrum[k] - correction)
    let pad = widths[i] * size / 2.0
    let center = clamp(
      x,
      last + pad,
      panel.right - remaining(i + 1) * size - pad,
    )
    last = center + pad
    panel.page.path(
      [[center, panel.top - font * 0.38], [x, panel.top], [x, y]],
      weight=0.42,
      dash="1.4 1",
    )
    panel.page.text(
      center,
      panel.top - font * 0.64,
      labels.get_or_default(k, ""),
      font * 0.9 * size,
    )
  }
}

///|
fn line_style(index : Int32, trace : Trace, mono : Bool) -> (String, String) {
  if mono {
    let dashes = ["", "4 1.5", "1 1", "5 2 1 2", "2 1 2 3", "6 2 2 2 1 2"]
    return ("#141820", dashes[index])
  }
  let c = trace.color
  (if valid_ink(c) { c } else { palette()[index] }, "")
}

///|
fn Panel::axes(
  p : Panel,
  zoom : Bool,
  vertical : Array[Double],
  fmt : (Double) -> String,
) -> Unit {
  let o = p.style
  let font = o.font
  let l = p.left
  let r = p.right
  let b = p.bottom
  let end = p.upper
  let (unit, suffix) = if end >= 1.0e9 {
    (1.0e9, "GHz")
  } else if end >= 1.0e6 {
    (1.0e6, "MHz")
  } else if end >= 1.0e3 {
    (1.0e3, "kHz")
  } else {
    (1.0, "Hz")
  }
  let target = Int32::max(
    2,
    Int32::min(7, ((r - l) / font / 3.65).floor().to_int()),
  )
  let marks = axis_marks(p.lower, end, unit, target, o.log && !zoom)
  let mut edge = @double.neg_infinity
  for k in marks {
    let v = (p.x)(k)
    let label = fmt(k / unit)
    let half = label.length().to_double() * font * 0.24
    if v - half < edge + font * 0.35 {
      continue
    }
    edge = v + half
    if o.grid {
      p.page.path(
        [[v, p.top], [v, b]],
        color="#c9cdd4",
        weight=0.3,
        dash="1.2 1.6",
      )
    }
    p.page.path([[v, b], [v, b - font * 0.38]])
    let align = if v + half > p.page.width - 2.0 ||
      (!zoom && o.zoom && v + half > r + 3.0) {
      "end"
    } else if v - half < l - 3.0 {
      "start"
    } else {
      "middle"
    }
    p.page.text(v, b + font * 1.17, label, font, align~)
  }
  for tick in vertical {
    let v = (p.y)(tick)
    if o.grid {
      p.page.path([[l, v], [r, v]], color="#c9cdd4", weight=0.3, dash="1.2 1.6")
    }
    p.page.path([[l, v], [l + font * 0.38, v]])
    if !zoom {
      p.page.text(l - 3.0, v + font * 0.32, fmt(tick), font, align="end")
    }
  }
  let title = (if zoom { "Zoom" } else { "Frequency" }) + " (" + suffix + ")"
  p.page.text((l + r) / 2.0, p.page.height - font * 0.46, title, font)
}

///|
/// Compose at paper scale in millimetres, including a shared y-axis and
/// an optional linear inset beside the main log-frequency panel.
pub fn spectrum(
  traces : FixedArray[Trace],
  o : Style,
  screen : Bool,
  fmt : (Double) -> String,
) -> Result[Scene, String] {
  let count = traces.length()
  if count == 0 || count > 6 {
    return Err("图中需要 1 至 6 条曲线。")
  }
  let a = traces[0]
  let error = chart_issue(a.fs, a.df, o)
  if error != "" {
    return Err(error)
  }
  let mm = 72.0 / 25.4
  let w = o.width * mm
  let height = o.height * mm
  let font = o.font
  let scene = Scene::new(w, height)
  let columns = Int32::max(
    1,
    Int32::min(count, ((w - 10.0) / (font * 7.6)).floor().to_int()),
  )
  let rows = if count > 1 { (count + columns - 1) / columns } else { 0 }
  let top = font *
    (rows.to_double() * 1.36 + (if o.marks { 2.15 } else { 1.05 }))
  let bottom = height - font * 2.95
  let left = font * (if screen { 4.85 } else { 3.8 })
  let right = w - font * 1.25
  if bottom - top < font * 4.0 ||
    right - left < (if o.zoom { 15.0 } else { 9.0 }) * font {
    return Err(
      "当前图幅容纳不下标注，请增大图幅或减小字号。",
    )
  }
  if count > 1 {
    for i in 0..<count {
      let (color, dash) = line_style(i, traces[i], o.mono)
      let x = 6.0 + (i % columns).to_double() * (w - 10.0) / columns.to_double()
      let y = ((i / columns).to_double() * 1.36 + 0.96) * font
      scene.path(
        [[x, y - font * 0.28], [x + font * 1.85, y - font * 0.28]],
        color~,
        weight=Double::max(0.72, o.line),
        dash~,
      )
      scene.text(
        x + font * 2.15,
        y,
        traces[i].label,
        font * 0.94,
        align="start",
      )
    }
  }
  fn y(v : Double) -> Double {
    bottom -
    (clamp(v, o.low, o.high) - o.low) * (bottom - top) / (o.high - o.low)
  }
  let count_y = Int32::min(
    8,
    Int32::max(3, ((bottom - top) / (font * 2.0)).floor().to_int()),
  )
  let vertical = ticks(o.low, o.high, count_y)
  scene.text(
    font * 0.95,
    (top + bottom) / 2.0,
    if o.psd {
      "PSD (dBFS/Hz)"
    } else {
      "Amplitude (dBFS)"
    },
    font,
    rotate=true,
  )
  fn panel(
    l : Double,
    r : Double,
    start : Double,
    end : Double,
    zoom : Bool,
  ) -> Unit {
    let log = o.log && !zoom
    let lo = if log { Double::max(start, a.df) } else { start }
    fn unit(v : Double) -> Double {
      if log {
        @math.log10(v)
      } else {
        v
      }
    }
    let first = unit(lo)
    let width = unit(end) - first
    fn x(v : Double) -> Double {
      l + (unit(v) - first) * (r - l) / width
    }
    let p : Panel = {
      page: scene,
      style: o,
      left: l,
      right: r,
      top,
      bottom,
      lower: lo,
      upper: end,
      x,
      y,
    }
    p.axes(zoom, vertical, fmt)
    for j in 0..<count {
      let i = count - 1 - j
      let (color, dash) = line_style(i, traces[i], o.mono)
      p.trace(traces[i], color, dash)
    }
    scene.path([[l, top], [r, top], [r, bottom], [l, bottom], [l, top]])
    if o.marks {
      p.annotate(a)
    }
  }
  let split = left + (right - left) * 0.61
  panel(left, if o.zoom { split } else { right }, o.left, o.right, false)
  if o.zoom {
    panel(split + font * 1.65, right, 0.0, o.zoomEnd, true)
  }
  Ok(scene)
}
