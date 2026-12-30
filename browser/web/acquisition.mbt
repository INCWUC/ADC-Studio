///|
#export_name("lower")
pub fn lower(t : FixedArray[Double], v : Double, after : Bool) -> Int32 {
  @wave.lower(t, v, after)
}

///|
fn describe_error(
  e : @wave.SampleError,
  time : (Double) -> String,
  number : (Int32) -> String,
  decimal : (Double, Int32) -> String,
) -> String {
  match e {
    @wave.InvalidTrace(msg) => msg
    @wave.NotEnough(n) =>
      "当前得到 " +
      number(n) +
      " 个样本，FFT 至少需要 64 点。请检查采样率、时钟及截取范围。"
    @wave.InvalidClock(name, t) =>
      "时钟 " +
      name +
      " 在 " +
      time(t) +
      " 处存在无效电平。请先截取连续的稳定区间。"
    @wave.UndefinedValue(name, i, t) =>
      name +
      " 在第 " +
      i.to_string() +
      " 个取样点（" +
      time(t) +
      "）含 X/Z、空值或非数值。请调整采样相位、截取时间或跳过启动区间。"
    @wave.OutOfRange(i, raw, bits) =>
      "第 " +
      i.to_string() +
      " 个码字为 " +
      decimal(raw, 6) +
      "，超出 " +
      bits.to_string() +
      " 位整数范围。请核对格式、位宽与编码。"
  }
}

///|
extern "js" fn invalid_preview(message : String) -> @wave.WindowPreview =
  #| (message) => {throw new Error(message)}

///|
fn preview(
  w : FixedArray[@wave.Trace],
  p : @wave.SamplePlan,
  clock : Bool,
  timing : @wave.Timeline,
  samples : FixedArray[Double],
  start : Int32,
  left : Double,
  right : Double,
  tol : Double,
) -> @wave.WindowPreview {
  @wave.preview(w, p, clock, timing, samples, start, left, right, tol) catch {
    @wave.InvalidTrace(msg) => invalid_preview(msg)
    _ => invalid_preview("预览范围无效。")
  }
}
