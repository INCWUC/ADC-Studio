///|
/// Export one row per output code. Only the first row carries the capture
/// metadata. Missing measurements become genuinely empty spreadsheet cells.
pub fn[T] density_table(
  r : @linearity.Density,
  o : @linearity.Options,
  tag : String,
  render : (Cell) -> T,
) -> FixedArray[FixedArray[T]] {
  let columns = [
    "code", "count", "percent", "model_count", "DNL_LSB", "INL_lower_LSB", "transition_LSB",
    "flag", "source", "stimulus", "fit", "span_V", "offset_LSB", "gain_error_LSB",
    "sigma_LSB", "noise_V", "status", "peak_V", "center_V", "DNL_limit", "INL_limit",
    "offset_limit", "gain_limit", "note",
  ]
  let empty = render(Empty)
  fn value(x : Double) -> T {
    if x.is_finite() {
      render(Numeric(x))
    } else {
      empty
    }
  }
  let dc = o.mode == "dc"
  let calibrated = o.known && !dc
  FixedArray::makei(r.count.length() + 1, fn(i) {
    if i == 0 {
      return FixedArray::makei(columns.length(), fn(k) {
        render(Text(columns[k]))
      })
    }
    let k = i - 1
    let row = FixedArray::make(columns.length(), empty)
    let flag = if !r.dnl[k].is_finite() {
      ""
    } else if r.count[k] == 0.0 {
      if r.expected[k] >= @linearity.MIN_HITS.to_double() {
        "suspect"
      } else {
        "unobserved"
      }
    } else if r.dnl[k].abs() >= o.dnlLimit {
      "width"
    } else {
      ""
    }
    row[0] = value(k.to_double())
    row[1] = value(r.count[k])
    row[2] = value(r.percent[k])
    row[3] = value(r.expected[k])
    row[4] = value(r.dnl[k])
    row[5] = value(r.inl[k])
    row[6] = value(r.transition[k])
    row[7] = render(Text(flag))
    if k == 0 {
      row[8] = render(Text(tag))
      row[9] = render(Text(o.mode))
      row[10] = render(Text(if dc { "" } else { o.fit }))
      row[11] = value(o.span)
      row[12] = value(r.offset)
      row[13] = value(r.gain)
      if dc {
        row[14] = value(r.sigma)
        row[15] = value(r.sigma * r.lsb)
      }
      row[16] = render(Text(if dc { "" } else { r.status }))
      if calibrated {
        row[17] = value(o.peak)
        row[18] = value(o.center)
      }
      row[19] = value(o.dnlLimit)
      row[20] = value(o.inlLimit)
      row[21] = value(o.offsetLimit)
      row[22] = value(o.gainLimit)
      row[23] = render(
        Text(
          if dc {
            "DC"
          } else if o.known {
            "calibrated"
          } else {
            "relative"
          },
        ),
      )
    }
    row
  })
}
