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
  let params : TraceParameters = {
    n: p.n,
    fs: c.fs * 1.0e6,
    osr: p.osr.to_double(),
    start: 0,
    win: p.win,
    nh: 5,
  }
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
      params: {
        fs: a.c.fs * 1.0e6,
        n,
        win: "Rectangular",
        osr: 1.0,
        nh: 5,
        start: 0,
      },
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
