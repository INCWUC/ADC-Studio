///|
/// A clock or auxiliary channel retains the values emitted by the
/// simulator, even when the main signal is a hexadecimal or binary word.
pub fn Column::samples(
  self : Column,
  mode : String,
  auxiliary : Bool,
) -> Result[FixedArray[Double], String] {
  let n = self.v.length()
  if n == 0 {
    return Err(self.name + " 没有采样值。")
  }
  if auxiliary {
    return Ok(self.v)
  }
  let digital = self.kind == "logic" || self.kind == "bus"
  if mode == "binary" {
    if self.binary.length() == n {
      return Ok(self.binary)
    }
    if self.kind != "bus" && self.packed == 0 {
      for v in self.v {
        if v != 0.0 && v != 1.0 && !v.is_nan() {
          return Err(
            "所选列包含非二进制字符。十进制数据请改选无符号或有符号整数。",
          )
        }
      }
    }
  } else if mode == "hex" {
    if self.hex.length() == n {
      return Ok(self.hex)
    }
    if self.packed == 0 && !digital {
      // Numeric matrix columns may contain decimal digits intended as
      // hex. Never turn a fractional level or an unknown into a code.
      let out = @dsp.zeroes(n)
      for i in 0..<n {
        let x = self.v[i]
        out[i] = if x >= 0.0 && x <= 9007199254740991.0 && x.floor() == x {
          radix_number(x.to_int64().to_string(), 16)
        } else {
          @double.not_a_number
        }
      }
      return Ok(out)
    }
  }
  Ok(self.v)
}

///|
pub fn Column::trace(
  self : Column,
  time : Column?,
  mode : String,
  override_scale : Double,
  linear : Bool,
  auxiliary : Bool,
  low : Double,
  high : Double,
) -> Result[Trace, String] {
  if self.v.length() == 0 {
    return Err(self.name + " 没有采样值。")
  }
  let scale = if override_scale != 0.0 {
    override_scale
  } else {
    match time {
      Some(x) if x.scale != 0.0 => x.scale
      _ => 1.0
    }
  }
  let t : FixedArray[Double] = match time {
    Some(x) => {
      if x.v.length() != self.v.length() {
        return Err(
          self.name +
          " 与所选时间轴长度不一致，请选择对应的 X 列。",
        )
      }
      let issue = check_times(x.v, self.name)
      if issue != "" {
        return Err(issue)
      }
      x.v
    }
    None => []
  }
  let digital = self.kind == "logic" || self.kind == "bus"
  let analog = mode is ("volt" | "diff" | "bits")
  let hold = digital || (!auxiliary && (!analog || !linear))
  match self.samples(mode, auxiliary) {
    Err(msg) => Err(msg)
    Ok(v) => Ok({ name: self.name, t, v, scale, hold, low, high, })
  }
}
