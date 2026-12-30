///|
/// A generated waveform has no captured time vector or simulator metadata.
/// Keep the analysis grid and the bit interpretation attached to the samples.
pub(all) struct GeneratedSource {
  name : String
  samples : FixedArray[Double]
  bits : Int32?
  note : String
  params : TraceParameters
}

///|
#export_name("loopSource")
pub fn loop_source(
  p : @shaping.LoopConfig,
  a : @sar.Network,
  r : @shaping.LoopRun,
) -> GeneratedSource {
  let c = a.c
  let params = synthesized_grid(
    r.samples,
    c.fs * 1.0e6,
    p.osr.to_double(),
    p.win,
  )
  set_search(params, "manual")
  set_frequency(params, r.fin)
  {
    name: "NS_" +
    p.architecture +
    "_" +
    c.bits.to_string() +
    "b_OSR" +
    p.osr.to_string() +
    ".csv",
    samples: r.samples,
    bits: p.output_bits(c),
    note: "NS-SAR 逐拍闭环模拟 · " +
    c.bits.to_string() +
    " bit · " +
    a.n.to_string() +
    " 拍 · " +
    p.output +
    " · 码中心归一化",
    params,
  }
}

///|
pub(all) struct SarStream {
  source : GeneratedSource
  residual : FixedArray[Double]
}

///|
#export_name("sarStream")
pub fn stream(a : @sar.Network, n : Int32) -> SarStream? {
  guard @sar.sine_record(a, n) is Some(r) else { return None }
  Some({
    source: {
      name: "SAR_" +
      a.c.bits.to_string() +
      "bit_" +
      a.n.to_string() +
      "cycles.csv",
      samples: r.samples,
      bits: Some(a.c.bits),
      note: "逐次逼近行为模型 · 固定失配与一阶建立",
      params: synthesized_grid(r.samples, a.c.fs * 1.0e6, 1.0, "Rectangular"),
    },
    residual: r.residual,
  })
}

///|
/// Copy the waveform's reference grid while retaining an explicit undefined
/// fin, as expected by consumers of the legacy JavaScript record format.
extern "js" fn independent_grid(
  p : Field,
  start : Int32,
  search : String,
) -> Field =
  #| (p,start,search)=>({...p,start,search,fin:undefined})

///|
#export_name("matchRecord")
pub fn match_record(
  model : SourceData,
  fin : Double,
  current : Review,
) -> Review {
  let source = current.source
  let start = current.p.get("start").number().to_int()
  let p = model.params
  let issue = @shaping.alignment_issue(
    current.p.get("fs").number(),
    p.get("fs").number(),
    source.samples.length(),
    start,
    p.get("n").number().to_int(),
    source.times.unwrap_or([]),
  )
  if issue != "" {
    return analysis_problem(issue)
  }
  let reference = analyze_record(source, independent_grid(p, start, "band"))
  if reference.reason != "" {
    return analysis_problem(reference.reason)
  }
  if !@shaping.carrier_matches(reference.tones[0].freq, fin, reference.df) {
    return analysis_problem(
      "带内主峰与仿真频率相差超过 0.45 个频点。请核对输入频点和测试激励。",
    )
  }
  reference
}

///|
/// Attach the same one-frame, five-harmonic plan to every synthesized
/// record. Array lengths are authoritative after cropping or conversion.
fn synthesized_grid(
  samples : FixedArray[Double],
  fs : Double,
  osr : Double,
  window : String,
) -> TraceParameters {
  { fs, n: samples.length(), win: window, osr, nh: 5, start: 0, }
}

///|
pub(all) struct TwoToneRecord {
  name : String
  samples : FixedArray[Double]
  example : Bool
  note : String
  params : TraceParameters
}

///|
#export_name("twoTone")
pub fn two_tone_record() -> TwoToneRecord {
  let samples = @dsp.two_tone()
  {
    name: "TwoTone_IM3_-78dBc.csv",
    samples,
    params: synthesized_grid(samples, 8192.0e3, 1.0, "Hann"),
    example: true,
    note: "双音算法示例 · F1 / F2 各 −8 dBFS · 近端 IM3 各 −78 dBc · IM2 各 −87 dBc",
  }
}

///|
#export_name("cdacStream")
pub fn cdac_stream(
  values : FixedArray[Double],
  bits : Int32,
) -> GeneratedSource? {
  guard @design.cdac_stream(values, bits) is Some(samples) else { return None }
  Some({
    samples,
    bits: Some(bits),
    name: "CDAC_" + bits.to_string() + "bit.csv",
    params: synthesized_grid(samples, 10.0e6, 1.0, "Rectangular"),
    note: "CDAC 静态传输模拟，10 MS/s 相干单音",
  })
}

///|
pub(all) struct ModelOutput {
  source : GeneratedSource
  clips : Int32
  residual : FixedArray[Double]
  state : FixedArray[Double]
  bin : Int32
}

///|
#export_name("simulate")
pub fn simulate(
  p : @shaping.SimpleModel,
  n : Int32,
  fs : Double,
) -> ModelOutput? {
  if !fs.is_finite() ||
    fs <= 0.0 ||
    !fields_of(n).integer() ||
    !fields_of(p).integers(["bits", "seed"]) {
    return None
  }
  guard @shaping.simulate(p, n) is Some(r) else { return None }
  Some({
    source: {
      samples: r.signal,
      bits: Some(p.bits),
      name: p.architecture +
      "_" +
      p.bits.to_string() +
      "bit_OSR" +
      @format.decimal(p.osr) +
      ".csv",
      params: synthesized_grid(r.signal, fs, p.osr, "Rectangular"),
      note: "离散时间逐位量化模型，非实测数据",
    },
    residual: r.residual,
    state: r.state,
    clips: r.clips,
    bin: r.bin,
  })
}

///|
#export_name("ntfSource")
pub fn ntf_source(
  samples : FixedArray[Double],
  bits : Int32,
  osr : Double,
  order : Int32,
) -> GeneratedSource {
  {
    name: "NTF_EF_" + order.to_string() + "ord_" + bits.to_string() + "bit.csv",
    params: synthesized_grid(samples, 16.0e6, osr, "Rectangular"),
    samples,
    bits: Some(bits),
    note: "自定义 NTF 的误差反馈量化器 · 理想模型",
  }
}

///|
pub(all) struct LoopOutput {
  source : GeneratedSource
  clipped : Int32
  peak : Double
}

///|
#export_name("closedLoop")
pub fn feedback(
  a : FixedArray[Double],
  b : FixedArray[Double],
  bits : Int32,
  osr : Double,
  level : Double,
  n : Int32,
) -> LoopOutput? {
  if !fields_of(bits).integer() || !fields_of(n).integer() {
    return None
  }
  guard @shaping.feedback(a, b, bits, osr, level, n) is Some(r) else {
    return None
  }
  Some({
    source: ntf_source(r.samples, bits, osr, a.length() - 1),
    clipped: r.clipped,
    peak: r.peak,
  })
}
