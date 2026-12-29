///|
#export_name("channelStats")
pub fn channel_stats(
  data : FixedArray[Double],
  time : Bool,
  scale : Double,
) -> @wave.ChannelStats {
  @wave.channel_stats(data, time, scale)
}

///|
#export_name("lower")
pub fn lower(t : FixedArray[Double], v : Double, after : Bool) -> Int32 {
  @wave.lower(t, v, after)
}

///|
#export_name("checkTimes")
pub fn check_times(t : FixedArray[Double], name : String) -> String {
  @wave.check_times(t, name)
}

///|
#export_name("countTransitions")
pub fn transitions(
  w : @wave.Trace,
  p : @wave.SamplePlan,
  times : FixedArray[Double],
  start : Double,
  step : Double,
  hits : FixedArray[UInt32],
) -> Unit {
  @wave.count_transitions(w, p, times, start, step, hits)
}

///|
extern "js" fn invalid_timeline(message : String) -> @wave.Timeline =
  #| (message) => {throw new Error(message)}

///|
extern "js" fn invalid_capture(message : String) -> @wave.Acquisition =
  #| (message) => {throw new Error(message)}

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
#export_name("timeline")
pub fn timeline(
  w : FixedArray[@wave.Trace],
  clock : @wave.Trace,
  s : @wave.SamplePlan,
  from : Double,
  to : Double,
  tol : Double,
  time : (Double) -> String,
  number : (Int32) -> String,
  decimal : (Double, Int32) -> String,
) -> @wave.Timeline {
  let clk = if s.sampling == "edge" { Some(clock) } else { None }
  @wave.timeline(w, clk, s, from, to, tol) catch {
    e => invalid_timeline(describe_error(e, time, number, decimal))
  }
}

///|
#export_name("acquire")
pub fn acquire(
  w : FixedArray[@wave.Trace],
  s : @wave.SamplePlan,
  t : @wave.Timeline,
  tol : Double,
  time : (Double) -> String,
  number : (Int32) -> String,
  decimal : (Double, Int32) -> String,
) -> @wave.Acquisition {
  @wave.acquire(w, s, t, tol) catch {
    e => invalid_capture(describe_error(e, time, number, decimal))
  }
}

///|
extern "js" fn invalid_preview(message : String) -> @wave.WindowPreview =
  #| (message) => {throw new Error(message)}

///|
#export_name("previewWave")
pub fn preview(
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

///|
#export_name("previewEnvelope")
pub fn envelope(
  w : @wave.Trace,
  begin : Double,
  end_time : Double,
) -> @wave.TracePreview {
  @wave.envelope(w, begin, end_time)
}
