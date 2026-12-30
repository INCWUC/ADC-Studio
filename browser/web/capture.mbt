///|
pub(all) struct ChannelMeta {
  id : Int32
  name : String
  axis : Int32
  kind : String?
  n : Int32
  unit : String
  fs : Field
  scale : Double
  first : Double
  last : Double
  bad : Int32
  duplicates : Int32
  min : Double
  max : Double
}

///|
pub(all) struct CaptureOptions {
  ids : FixedArray[Int32]
  channels : FixedArray[ChannelMeta]
  notices : FixedArray[String]
  time : Int32
  n : Int32
  first : Double
  last : Double
  has_first : Bool
  has_last : Bool
}

///|
pub(all) struct CaptureOutput {
  data : @wave.Capture
  description : String
  signal : String
  axis : String
  warnings : FixedArray[String]
  channels : FixedArray[String]
  n : Int32
}

///|
extern "js" fn capture_failure(msg : String) -> CaptureOutput =
  #| msg=>{throw Error(msg)}

///|
fn sample_time(v : Double) -> String {
  @format.time_label(v, 5)
}

///|
fn sample_count(n : Int32) -> String {
  @format.thousands(n.to_double())
}

///|
fn capture_message(e : @wave.CaptureError) -> String {
  match e {
    @wave.Configuration(msg) => msg
    @wave.Sample(problem) =>
      describe_error(problem, sample_time, sample_count, @format.short)
    @wave.Outside(lo, hi) =>
      "时间范围超过信号交集（" +
      sample_time(lo) +
      " 至 " +
      sample_time(hi) +
      "）。请调整起止时间。"
    @wave.BrokenClock(pct, i, t0, t1) =>
      "时钟周期的最大偏差达到 " +
      @format.short(pct, 2) +
      "%，可能有漏沿或多沿。第 " +
      i.to_string() +
      " 至 " +
      (i + 1).to_string() +
      " 个采样点（" +
      sample_time(t0) +
      " 至 " +
      sample_time(t1) +
      "）间隔为 " +
      sample_time(t1 - t0) +
      "。请检查时钟、阈值及起止时间。"
  }
}

///|
#export_name("checkSelection")
pub fn check_selection(
  p : @wave.SamplePlan,
  ids : FixedArray[Int32],
  clock : Int32,
) -> String {
  @wave.check_selection(p, ids, clock)
}

///|
fn sampling_summary(
  waves : FixedArray[@wave.Trace],
  clock : @wave.Trace,
  s : @wave.SamplePlan,
  rate : Double,
) -> String {
  if s.sampling == "rows" {
    return if waves[0].t.length() > 0 {
      "按时间列逐行取样"
    } else {
      "按文件顺序逐行取样"
    }
  }
  let mut description = if s.sampling == "grid" {
    "固定 " + @format.hz(rate, 6) + " · 延时 " + sample_time(s.phaseSec)
  } else {
    let edge = if s.falling { "下降沿" } else { "上升沿" }
    let stride = if s.stride == 1 {
      ""
    } else {
      " · 每 " + s.stride.to_string() + " 个边沿"
    }
    clock.name +
    " " +
    edge +
    " · " +
    @format.short(s.threshold, 6) +
    " V · 延时 " +
    sample_time(s.phaseSec) +
    stride
  }
  let interpolation = if waves.iter().all(fn(w) { w.hold }) {
    "前值保持"
  } else if waves.iter().all(fn(w) { !w.hold }) {
    "线性插值"
  } else {
    "模拟量插值，逻辑量前值保持"
  }
  description += " · " + interpolation
  description
}

///|
fn capture_warnings(
  main : @wave.Trace,
  p : @wave.SamplePlan,
  o : CaptureOptions,
  result : @wave.Capture,
) -> FixedArray[String] {
  let messages = o.notices.iter().to_array()
  let t = result.timing
  let values = result.values
  if p.sampling == "rows" &&
    main.t.length() > 0 &&
    o.channels
    .iter()
    .any(fn(c) {
      c.axis >= 0 &&
      c.max > c.min &&
      !o.ids.iter().any(fn(id) { id == c.id }) &&
      @wave.clock_score(c.name) > 0
    }) {
    messages.push(
      "文件中有时钟或转换完成信号。逐行取样要求每行正好对应一次转换，否则请改用时钟边沿取样。",
    )
  }
  if main.t.length() == 0 &&
    o.channels.iter().any(fn(c) { c.kind is Some("time") }) {
    messages.push(
      "已忽略文件中的时间列，逐行使用手动采样率。",
    )
  }
  if result.coverage.shared {
    messages.push("仅使用所选信号共同覆盖的时间段。")
  }
  if p.sampling == "edge" {
    if t.deltaPct > 0.5 {
      messages.push(
        "时钟周期间隔有波动，按平均采样率标定频率轴。请确认这是预期的时钟抖动。",
      )
    }
    if p.phaseSec.abs() >= t.minPeriod / p.stride.to_double() {
      messages.push(
        "延时超过一个原始边沿周期，样本可能来自另一转换周期。",
      )
    }
  }
  if values.near > 0 {
    messages.push(
      sample_count(values.near) +
      " 个位电平靠近判决阈值，请避开切换沿。",
    )
  }
  if values.maxGap * t.fs > 1.05 {
    messages.push(
      "个别插值区间超过采样周期，原始波形可能较稀疏。高精度测量优先使用 Spectre strobe 输出。",
    )
  }
  if (values.maximum - values.minimum).abs() < 1.0e-14 {
    messages.push(
      "采样结果为常量（" +
      @format.short(values.firstRaw, 6) +
      "），请核对信号、位宽和采样时刻。",
    )
  }
  if values.clip > 0 {
    messages.push(
      sample_count(values.clip) +
      " 点超出满量程，请核对峰值与直流中点。",
    )
  }
  FixedArray::from_array(messages[:])
}

///|
#export_name("captureData")
pub fn capture_data(
  waves : FixedArray[@wave.Trace],
  clock : @wave.Trace,
  p : @wave.SamplePlan,
  o : CaptureOptions,
) -> CaptureOutput {
  let source = if p.sampling == "edge" { Some(clock) } else { None }
  let start = if o.has_first { Some(o.first) } else { None }
  let end = if o.has_last { Some(o.last) } else { None }
  let data = @wave.capture(waves, source, p, start, end) catch {
    e => return capture_failure(capture_message(e))
  }
  let channels = FixedArray::makei(waves.length(), fn(i) { waves[i].name })
  let main = waves[0]
  let signal = match p.mode {
    "diff" => channels.iter().join(" − ")
    "bits" => channels[0] + " … " + channels[channels.length() - 1]
    _ => main.name
  }
  let axis = if main.t.length() == 0 {
    "手动采样率"
  } else if o.time == -2 {
    let index = o.channels[o.ids[0]].axis
    if o.ids.iter().any(fn(i) { o.channels[i].axis != index }) {
      "各信号独立 X 列"
    } else {
      o.channels[index].name
    }
  } else {
    o.channels[o.time].name
  }
  let warnings = capture_warnings(main, p, o, data)
  let n = @wave.chosen_length(data.timing.times.length(), o.n)
  {
    data,
    signal,
    axis,
    warnings,
    n,
    channels,
    description: sampling_summary(waves, clock, p, data.timing.fs),
  }
}

///|
#export_name("previewRange")
pub fn preview_range(
  data : @wave.Capture,
  position : Double,
) -> @wave.PreviewRange {
  data.preview_range(position).unwrap()
}
