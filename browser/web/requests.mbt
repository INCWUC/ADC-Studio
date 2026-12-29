///|
#export_name("fftIssue")
pub fn fft_issue(draft : @dsp.Draft, length : Int32) -> String {
  match draft.issue(length) {
    None => ""
    Some(Frames) => "平均段数需在 1 到 128 之间"
    Some(LowBand) =>
      "排除低频点后有效带宽不足，请减少直流保护点数或增大 FFT 点数"
    Some(Radius) => "谱线积分半宽需在 0 到 64 之间"
    Some(Input) => "请输入 0 到 Fs/2 之间的基波频率"
    Some(Blocked) =>
      "指定频率落在直流保护区，请增加点数或调整输入频率"
    Some(TooShort) =>
      "该点数和平均段数需要 " +
      @format.thousands(draft.n * draft.frames) +
      " 点，请减小点数或平均段数"
    Some(Sampling) => "采样频率必须在 0.001 Hz 至 100 THz 之间"
    Some(Start) =>
      "起始点之后的数据不足，请减少 FFT 点数或调整起始点"
    Some(Length) => "FFT 点数必须是 64 至 1,048,576 的整数"
    Some(Bandwidth) =>
      "所选带宽少于 12 个频点，请增加点数或降低 OSR"
    Some(Harmonics) => "谐波阶数需在 2 到 12 之间"
  }
}

///|
pub(all) struct SegmentCheck {
  incomplete : Int32
  level : Double
  sndr : Double
  freq : Double
  worst : Int32?
  warnings : FixedArray[String]
}

///|
#export_name("frameStats")
pub fn frame_stats(
  rows : FixedArray[@dsp.Segment],
  df : Double,
) -> SegmentCheck {
  let stats = @dsp.stability(rows, df)
  let warnings : Array[String] = []
  if stats.incomplete > 0 {
    warnings.push(stats.incomplete.to_string() + " 段无法单独测量")
  }
  if stats.freq > 0.5 {
    warnings.push("主峰相差 " + @format.short(stats.freq, 3) + " 个频点")
  }
  if stats.level > 1.0 {
    warnings.push(
      "基波电平极差 " + @format.metric(stats.level, 2) + " dB",
    )
  }
  if stats.sndr > 3.0 {
    warnings.push("SNDR 极差 " + @format.metric(stats.sndr, 2) + " dB")
  }
  {
    incomplete: stats.incomplete,
    level: stats.level,
    sndr: stats.sndr,
    freq: stats.freq,
    worst: stats.worst,
    warnings: FixedArray::from_array(warnings[:]),
  }
}
