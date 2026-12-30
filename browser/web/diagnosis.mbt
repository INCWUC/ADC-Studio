///|
/// Structural views of the browser analysis. Only read scalar fields and
/// existing arrays. Reuse the waveform and spectrum in place during review.
pub(all) struct Review {
  reason : String
  stability : SegmentCheck
  search : String
  peak : Int32
  globalPeak : Int32
  df : Double
  radius : Int32
  dcBins : Int32
  clip : Int32
  drift : Double
  snr : Double
  sndr : Double
  dc : Double
  tones : FixedArray[@dsp.Tone]
  spurs : FixedArray[@dsp.Spur]
  leakage : Bool
  offsetBins : Double
  last : Int32
  floor : Double
  enbw : Double
  slope : Double
  slopeFit : Double
  slopeGroups : Int32
  slopeLo : Double
  slopeHi : Double
  spectrum : FixedArray[Double]
  x : FixedArray[Double]
  p : Field
  source : SourceData
  frames : Int32
  segments : FixedArray[FrameResult]
  power : FixedArray[Double]
  min : Double
  max : Double
  half : Int32
  enob : Double
  thd : Double
  sfdr : Double
  density : Double
  noiseDb : Double
  integratedRms : Double
  signalHz : Double
  spurBin : Int32
}

///|
pub(all) struct Finding {
  level : String
  title : String
  evidence : String
  action : String
  bin : Int32?
}

///|
fn spectrum_warnings(
  a : Review,
  rate_changed : Bool,
  search_name : String,
  main_lobe : Int32,
) -> FixedArray[String] {
  let messages : Array[String] = []
  if a.reason != "" {
    messages.push(a.reason + "，请检查采样率、OSR 与数据列。")
  }
  if a.stability.warnings.length() > 0 {
    messages.push(
      "分段检查发现" +
      a.stability.warnings.iter().join("，") +
      "。请确认各段稳态一致，再使用平均频谱。",
    )
  }
  if rate_changed {
    messages.push(
      "频率轴已手动修改，取样数据与绝对时间未变。如需重新取样，请使用上方的重新取样按钮。",
    )
  }
  if a.search != "all" && a.peak != a.globalPeak {
    messages.push(
      "全谱最大峰位于 " +
      @format.hz(a.globalPeak.to_double() * a.df, 3) +
      "，当前按" +
      search_name +
      "识别基波。请核对输入。",
    )
  }
  if a.radius < main_lobe - 1 {
    messages.push(
      "当前积分半宽小于窗函数的主瓣范围，噪声和失真可能被高估。",
    )
  }
  if a.clip > 0 {
    messages.push(
      @format.thousands(a.clip.to_double()) +
      " 个样本超过满量程。请核对导入时的幅值归一化设置。",
    )
  }
  if a.drift.abs() > 3.0 {
    messages.push(
      "首尾八分之一段的交流功率相差 " +
      @format.metric(a.drift.abs(), 1) +
      " dB。请检查启动瞬态、输入幅度变化或截取位置。",
    )
  }
  if a.snr > 200.0 || a.sndr > 200.0 {
    messages.push(
      "噪声或失真已接近数值计算精度，极高的 dB 数值不能作为真实器件性能。",
    )
  }
  let mut overlap = false
  let mut crossing = false
  let mut inside = false
  for i in 0..<a.tones.length() {
    let tone = a.tones[i]
    if tone.inside && tone.overlap {
      overlap = true
    }
    if i > 0 {
      if tone.edge {
        crossing = true
      }
      if tone.inside {
        inside = true
      }
    }
  }
  if overlap {
    messages.push(
      "带内谐波与直流或其他谱线的积分区间重叠，无法单独分离 SNR 与 THD。请增加点数、调整输入频率或缩小积分半宽。",
    )
  }
  if crossing {
    messages.push(
      "谐波积分区间跨越带宽边界，已隐藏 SNR 与 THD。请调整带宽或增加点数。",
    )
  } else if !inside {
    messages.push("指定谐波均在带外，带内 THD 不可用。")
  }
  if a.dc.abs() > 0.1 {
    messages.push(
      "直流偏置超过满量程的 10%，FFT 前已扣除各段的加权均值。",
    )
  }
  FixedArray::from_array(messages[:])
}

///|
fn review_timing(
  c : CaptureRecord,
  clock : String,
  rate : Double,
) -> FixedArray[Finding] {
  let out : Array[Finding] = []
  if clock != "" {
    let varied = c.deltaPct > 0.5
    let title = clock + (if varied { " 周期波动" } else { " 取样间隔" })
    let evidence = "全记录间隔 " +
      @format.time_label(c.minPeriod, 7) +
      " – " +
      @format.time_label(c.maxPeriod, 7) +
      "，相对均值最大偏差 " +
      @format.metric(c.deltaPct, 3) +
      "%。"
    let action = if varied {
      "检查时钟阈值、触发沿与周期抖动。频率轴按平均间隔计算。"
    } else {
      "重复码本身不代表漏采。"
    }
    out.push({
      title,
      evidence,
      action,
      bin: None,
      level: if varied {
        "warn"
      } else {
        "info"
      },
    })
  }
  if c.near > 0 {
    out.push({
      title: "位线切换风险",
      evidence: @format.thousands(c.near.to_double()) +
      " 个位电平与判决阈值的距离小于摆幅的 5%。",
      action: "打开延时扫描，选择远离跳变的稳定区间。",
      bin: None,
      level: "warn",
    })
  }
  if c.maxGap * rate > 1.05 {
    out.push({
      title: "插值跨度过大",
      evidence: "最长插值区间为 " +
      @format.time_label(c.maxGap, 5) +
      "，超过一个采样周期。",
      action: "检查瞬态保存步长和 strobe 输出。",
      bin: None,
      level: "warn",
    })
  }
  for w in c.warnings {
    if w.contains("有波动") ||
      w.contains("靠近判决阈值") ||
      w.contains("个别插值区间") ||
      w.contains("采样结果为常量") ||
      w.contains("点超出满量程") {
      continue
    }
    out.push({
      title: "取样提示",
      evidence: w,
      action: "核对导入映射和时间范围。",
      bin: None,
      level: "warn",
    })
  }
  FixedArray::from_array(out[:])
}

///|
fn review_spectrum(
  a : Review,
  n : Int32,
  window : String,
  bits : Int32,
) -> FixedArray[Finding] {
  if a.reason != "" {
    return []
  }
  let items : Array[Finding] = []
  let manual = a.search == "manual"
  let off = a.leakage || a.offsetBins > 0.06
  let estimate = if window == "Rectangular" && !manual {
    "矩形窗仅检查邻点能量。"
  } else {
    (if manual { "指定" } else { "估算" }) +
    "偏移 " +
    @format.metric(a.offsetBins, 4) +
    " bin。"
  }
  let leak = if a.leakage {
    "邻点功率超过峰值的 −50 dBc，可能存在泄漏。"
  } else {
    ""
  }
  items.push({
    title: if off {
      "相干性待核对"
    } else {
      "基波与频率栅格"
    },
    evidence: estimate +
    leak +
    "最近整周期频率 " +
    @format.hz(a.peak.to_double() * a.df, 7) +
    "，每段 " +
    a.peak.to_string() +
    " 周期。",
    action: if off {
      "核对激励和采样率，调整至整数周期或使用低旁瓣窗。"
    } else {
      "请用实际激励频率确认相干性。"
    },
    bin: Some(a.peak),
    level: if off {
      "warn"
    } else {
      "info"
    },
  })
  let peaks = @dsp.peak_checks(
    a.tones,
    a.spurs,
    a.radius,
    a.last,
    a.floor,
    a.enbw,
    a.df,
  )
  if peaks.second {
    let h = a.tones[1]
    let difference = if peaks.compare_third {
      " 高于 HD3 " + @format.metric(h.dbc - a.tones[2].dbc, 1) + " dB。"
    } else {
      ""
    }
    items.push({
      title: "二次谐波突出",
      evidence: "HD2 " +
      @format.metric(h.dbc, 2) +
      " dBc，折叠后位于 " +
      @format.hz(h.freq, 5) +
      "。" +
      difference,
      action: "先检查信号源谐波与泄漏，再核对差分两路的增益、偏置和建立时间。",
      bin: Some(h.bin),
      level: "warn",
    })
  }
  if peaks.third {
    let h = a.tones[2]
    items.push({
      title: "三次谐波突出",
      evidence: "HD3 " +
      @format.metric(h.dbc, 2) +
      " dBc，位于 " +
      @format.hz(h.freq, 5) +
      "。",
      action: "降低输入幅度复测，检查输入驱动和采样开关的非线性。",
      bin: Some(h.bin),
      level: "warn",
    })
  }
  if peaks.nonharmonic {
    let s = a.spurs[0]
    items.push({
      title: "非谐波杂散",
      evidence: "最大杂散 " +
      @format.hz(s.freq, 6) +
      "，相对基波 " +
      @format.metric(s.dbc, 2) +
      " dBc。",
      action: "核对信号源、时钟馈通或交织失配，改变输入频率后对比杂散位置。",
      bin: Some(s.bin),
      level: "warn",
    })
  }
  let trend : @dsp.Trend = {
    slope: a.slope,
    fit: a.slopeFit,
    groups: a.slopeGroups,
  }
  let unreliable = a.leakage || a.clip > 0 || a.stability.warnings.length() > 0
  if @dsp.shape_evidence(
      a.spectrum,
      a.tones,
      n,
      a.dcBins,
      a.radius,
      a.df,
      trend,
      a.slopeLo,
      a.slopeHi,
      unreliable,
    )
    is Some(fit) {
    let data = fit.trend
    let scope = if fit.wide { "宽带复核" } else { "带内" }
    let note = if fit.wide { " 此拟合独立于带内积分。" } else { "" }
    let evidence = scope +
      " " +
      @format.hz(fit.lo, 3) +
      " – " +
      @format.hz(fit.hi, 3) +
      " 的 " +
      data.groups.to_string() +
      " 组中位电平拟合为 " +
      @format.metric(data.slope, 1) +
      " dB/dec，R² = " +
      @format.metric(data.fit, 3) +
      "。" +
      note
    items.push({
      title: "噪声谱随频率上升",
      evidence,
      action: "符合高频噪声上升的整形特征。请结合 NTF 与不同 OSR 的带内噪声复核，斜率不能单独确定阶数。",
      bin: None,
      level: "info",
    })
  }
  if bits > 0 {
    let runs = @dsp.rail_runs(a.x, bits)
    if runs.suspect {
      items.push({
        title: "端码停留",
        evidence: "触及端码 " +
        @format.thousands(runs.hits.to_double()) +
        " 次，最长连续 " +
        runs.longest.to_string() +
        " 点。",
        action: "可能存在饱和，也可能是低频大幅输入。降低激励幅度后检查波峰。",
        bin: None,
        level: "warn",
      })
    }
  }
  FixedArray::from_array(items[:])
}
