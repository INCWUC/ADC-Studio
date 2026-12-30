///|
/// Size accounting uses host identity. A sampled waveform and its
/// resampled derivative can refer to the same local input file.
pub(all) struct Allocation[T] {
  handle : T
  bytes : Double
}

///|
pub fn[T] unique_size(
  data : FixedArray[Allocation[T]],
  same : (T, T) -> Bool,
) -> Double {
  let mut total = 0.0
  for i in 0..<data.length() {
    let item = data[i]
    let mut duplicate = false
    for j in 0..<i {
      if same(data[j].handle, item.handle) {
        duplicate = true
        break
      }
    }
    if !duplicate {
      total += item.bytes
    }
  }
  total
}

///|
pub fn title_taken(
  titles : FixedArray[String],
  editing : Int32,
  original : String,
  draft : String,
) -> Bool {
  let text = draft.trim().to_owned()
  let name = if text == "" { original } else { text }
  for i in 0..<titles.length() {
    if i != editing && titles[i] == name {
      return true
    }
  }
  false
}
