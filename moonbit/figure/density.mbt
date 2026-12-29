///|
pub(all) struct DensityPlot {
  drawing : Scene
  left : Double
  right : Double
  x0 : Int32
  x1 : Int32
  x : (Int32) -> Double
}

///|
pub fn curve_label(view : String) -> String {
  match view {
    "dnl" => "DNL (LSB)"
    "inl" => "INL (LSB)"
    "transition" => "Transition (LSB)"
    "count" => "Hits"
    _ => "Probability (%)"
  }
}

///|
fn curves(
  list : FixedArray[@linearity.Density],
  view : String,
  ideal : Bool,
) -> Array[FixedArray[Double]] {
  let datasets : Array[FixedArray[Double]] = []
  for r in list {
    datasets.push(
      match view {
        "count" => r.count
        "percent" => r.percent
        "dnl" => r.dnl
        "inl" => r.inl
        _ => r.transition
      },
    )
  }
  if ideal {
    let first = list[0]
    match view {
      "count" => datasets.push(first.expected)
      "percent" =>
        datasets.push(
          FixedArray::makei(first.count.length(), fn(k) {
            100.0 * first.expected[k] / first.total
          }),
        )
      "transition" =>
        datasets.push(
          FixedArray::makei(first.transition.length(), fn(i) {
            if first.transition[i].is_finite() {
              i.to_double()
            } else {
              @double.not_a_number
            }
          }),
        )
      _ => ()
    }
  }
  datasets
}

///|
/// A thin histogram uses independent bars. For long records or overlays
/// group the code axis at constant stride and preserve both extrema.
fn plot_codes(
  page : Scene,
  values : FixedArray[Double],
  start : Int32,
  end : Int32,
  x : (Int32) -> Double,
  y : (Double) -> Double,
  bar : Bool,
  w : Double,
  color : String,
  ideal : Bool,
) -> Unit {
  let size = end - start + 1
  let stride = (size + 3199) / 3200
  let points : Array[FixedArray[Double]] = []
  let width = Double::max(0.32, w / size.to_double() * 0.76)
  for k = start; k <= end; k = k + stride {
    if bar && stride == 1 {
      if k < values.length() && values[k].is_finite() && values[k] != 0.0 {
        page.path(
          [[x(k), y(0.0)], [x(k), y(values[k])]],
          color="#3979ed",
          weight=width,
        )
      }
      continue
    }
    let mut low = -1
    let mut high = -1
    let stop = Int32::min(values.length(), Int32::min(end + 1, k + stride))
    for i in k..<stop {
      if !values[i].is_finite() {
        continue
      }
      if low < 0 || values[i] < values[low] {
        low = i
      }
      if high < 0 || values[i] > values[high] {
        high = i
      }
    }
    if low < 0 {
      continue
    }
    let a = Int32::min(low, high)
    let b = Int32::max(low, high)
    points.push([x(a), y(values[a])])
    if a != b {
      points.push([x(b), y(values[b])])
    }
  }
  if !points.is_empty() {
    page.path(
      FixedArray::from_array(points[:]),
      color~,
      weight=if ideal { 1.0 } else { 0.74 },
      dash=if ideal { "3 1.5" } else { "" },
    )
  }
}

///|
/// Make a histogram or transfer plot suitable for SVG, PDF and raster
/// exports. DC data is padded by two codes on each side of all samples.
pub fn density_plot(
  list : FixedArray[@linearity.Density],
  view : String,
  dc : Bool,
  ideal : Bool,
  narrow : Bool,
  format : (Double) -> String,
) -> DensityPlot? {
  if list.length() < 1 || list.length() > 6 {
    return None
  }
  let n = list[0].count.length()
  if n < 2 || list.iter().any(fn(r) { r.count.length() != n }) {
    return None
  }
  let bins = view == "count" || view == "percent"
  let mut x0 = 0
  let mut x1 = n - 1
  if dc {
    x0 = n - 1
    x1 = 0
    for r in list {
      x0 = Int32::min(x0, r.first - 2)
      x1 = Int32::max(x1, r.last + 2)
    }
    x0 = Int32::max(0, x0)
    x1 = Int32::min(n - 1, x1)
    if x1 <= x0 {
      x0 = 0
      x1 = n - 1
    }
  }
  let datasets = curves(list, view, ideal)
  let w = if narrow { 310.0 } else { 478.0 }
  let h = if narrow { 216.0 } else { 210.0 }
  let l = 51.0
  let r = w - 12.0
  let t = if list.length() > 1 { 23.0 } else { 13.0 }
  let b = h - 34.0
  let scene = Scene::new(w, h)

  let mut low = 0.0
  let mut high = 0.0
  for values in datasets {
    for v in values {
      if v.is_finite() {
        low = Double::min(low, v)
        high = Double::max(high, v)
      }
    }
  }
  let max_value = Double::max(low.abs(), high)
  let ymax = 1.09 * (if max_value == 0.0 { 1.0 } else { max_value })
  let ymin = if bins || low >= 0.0 { 0.0 } else { -ymax }
  fn x(i : Int32) -> Double {
    l + (r - l) * ((i - x0).to_double() + 0.5) / (x1 - x0 + 1).to_double()
  }
  fn y(v : Double) -> Double {
    b - (b - t) * (v - ymin) / (ymax - ymin)
  }
  for i in 0..<=4 {
    let v = ymin + (ymax - ymin) * i.to_double() / 4.0
    let color = if v == 0.0 { "#99abc6" } else { "#d8dfeb" }
    scene.path([[l, y(v)], [r, y(v)]], color~, weight=0.45, dash="2 2")
    scene.axis_caption(l - 4.0, y(v) + 3.0, format(v), align="end")
  }
  let ticks = Int32::min(if narrow { 4 } else { 6 }, x1 - x0)
  for i in 0..<=ticks {
    let k = (x0.to_double() +
      ((x1 - x0) * i).to_double() / ticks.to_double() +
      0.5)
      .floor()
      .to_int()
    scene.path([[x(k), t], [x(k), b]], color="#d8dfeb", weight=0.45, dash="2 2")
    scene.axis_caption(x(k), b + 12.0, k.to_string())
  }
  scene.axis_caption(11.0, (b + t) / 2.0, curve_label(view), rotate=true)
  scene.axis_caption((l + r) / 2.0, h - 5.0, "Output code")
  let colors = palette()
  for j in 0..<datasets.length() {
    let model = j == list.length()
    let color = if model { "#e58716" } else { colors[j] }
    if list.length() > 1 && !model {
      let lx = l + j.to_double() * (r - l) / list.length().to_double()
      scene.path([[lx, 10], [lx + 15.0, 10]], color~, weight=1.25)
      scene.axis_caption(
        lx + 19.0,
        13,
        "#" + (j + 1).to_string(),
        align="start",
      )
    }
    let bars = (view == "dnl" || bins) && list.length() == 1 && !model
    plot_codes(scene, datasets[j], x0, x1, x, y, bars, r - l, color, model)
  }
  scene.path(
    [[l, t], [r, t], [r, b], [l, b], [l, t]],
    color="#243852",
    weight=0.65,
  )
  Some({ drawing: scene, left: l, right: r, x0, x1, x, })
}

///|
fn Scene::axis_caption(
  self : Scene,
  x : Double,
  y : Double,
  s : String,
  rotate~ : Bool = false,
  align~ : String = "middle",
) -> Unit {
  self.text(x, y, s, 9.0, align~, rotate~, color="#233654")
}
