///|
/// Resolve channels by the captured signal names. Never reuse column
/// positions across files that can arrive in a different simulator order.
#export_name("remapPlan")
pub fn remap_plan(
  channels : FixedArray[ChannelMeta],
  c : CaptureRecord,
) -> ImportPlan {
  let s = c.settings
  let refs : FixedArray[@bench.ChannelRef] = FixedArray::makei(
    channels.length(),
    fn(i) { { name: channels[i].name, axis: channels[i].axis, } },
  )
  let r = remap(
    refs,
    c.channels,
    s.sampling == "edge",
    c.clock.unwrap_or("undefined"),
    s.time,
    c.timeColumn.unwrap_or("undefined"),
  )
  let bits = s.mode == "bits"
  {
    ..s,
    index: r.ids[0],
    time: r.time,
    clock: if s.sampling == "edge" {
      r.clock
    } else {
      s.clock
    },
    minus: if s.mode == "diff" {
      r.ids[1]
    } else {
      s.minus
    },
    mapping: if bits {
      r.ids
    } else {
      s.mapping
    },
    msb: bits || s.msb,
  }
}

///|
extern "js" fn with_record_parameters(
  s : DecodedSource,
  p : Field,
) -> SourceData =
  #| (s,params)=>({...s,params})

///|
extern "js" fn applied_grid(p : Field, n : Int32, fs : Double) -> Field =
  #| (params,n,fs)=>({...params,n,fs})

///|
fn incoming_parameters(p : TraceParameters) -> Field = "%identity"

///|
/// After sampling, verify the observed rate against the locked analysis
/// grid. Preserve original times and the applied user settings separately.
fn acquire_grid(
  data : InputData,
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
  p : Field,
  requested : String,
  label : String,
  policy : String,
  automatic : Bool,
  phase : Double,
) -> SourceData {
  let base = parameter_draft(p)
  let settings = {
    ..s,
    phaseSec: phase,
    n: if automatic {
      0
    } else {
      base.n.to_int()
    },
    win: p.get("win").string(),
    osr: base.osr,
  }
  let record = extract_wave(
      data,
      channels,
      settings,
      base.nh.to_int(),
      requested,
      label,
    ).source
  let size = record.samples.length()
  let guard_message = analysis_issue(incoming_parameters(record.params), size)
  if guard_message != "" {
    invalid_input(guard_message)
  }
  let observed = record.params.fs
  let locked = policy != "first"
  if locked && !@bench.compatible_rate(observed, base.fs) {
    let reason = match policy {
      "replacement" =>
        "新文件采样率变化，请重新导入并检查时标。"
      "phase" =>
        "取样率与 FFT 标尺不符，请先恢复实际采样率。"
      _ =>
        "采样率 " +
        @format.hz(observed, 7) +
        " 与基准 " +
        @format.hz(base.fs, 7) +
        " 不同，无法统一比较。"
    }
    invalid_input(reason)
  }
  let applied = applied_grid(
    p,
    record.params.n,
    if locked {
      base.fs
    } else {
      observed
    },
  )
  let problem = analysis_issue(applied, size)
  if problem != "" {
    invalid_input(problem)
  }
  with_record_parameters(record, applied)
}

///|
#export_name("samplePlan")
pub fn sample_plan(
  data : InputData,
  channels : FixedArray[ChannelMeta],
  c : CaptureRecord,
  params : Field,
  label : String,
  replace : Bool,
  phase : Double,
) -> SourceData {
  let s = if replace { remap_plan(channels, c) } else { c.settings }
  acquire_grid(
    data,
    channels,
    s,
    params,
    c.requested,
    label,
    if replace {
      "replacement"
    } else {
      "phase"
    },
    false,
    if replace {
      s.phaseSec
    } else {
      phase
    },
  )
}

///|
#export_name("measureCorner")
pub fn measure_corner(
  data : InputData,
  p : Field,
  template : CaptureRecord?,
  automatic : Bool,
  label : String,
) -> Review {
  guard describe_channels(
      data.cols,
      p.get("fs").number(),
      p.get("win").string(),
    )
    is Some(info) else {
    return analysis_problem(
      "文件中没有可用的信号列，请检查表头和波形范围。",
    )
  }
  let (settings, requested, policy) = match template {
    Some(c) => (remap_plan(info.channels, c), c.requested, "reference")
    None => (info.initial, "auto", "first")
  }
  let record = acquire_grid(
    data,
    info.channels,
    settings,
    p,
    requested,
    label,
    policy,
    automatic && template is None,
    settings.phaseSec,
  )
  let measured = analyze_record(record, record.params)
  if measured.reason != "" {
    return analysis_problem(measured.reason)
  }
  if !measured.sndr.is_finite() {
    return analysis_problem("SNDR 不可用，请检查输入信号。")
  }
  measured
}

///|
pub(all) struct CornerMetrics {
  sndr : Double
  sfdr : Double
  snr : Double
  enob : Double
  thd : Double
  fin : Double
  peak : Int32
  level : Double
  notes : String
  clip : Int32
  unstable : Bool
  fs : Double
  signal : String
  acquisition : String
}

///|
extern "js" fn sampling_method(c : CaptureRecord) -> String =
  #| c=>c.method||''

///|
#export_name("cornerMetrics")
pub fn corner_metrics(a : Review, notes : FixedArray[String]) -> CornerMetrics {
  let (fs, signal, acquisition) = match a.source.capture {
    Some(c) =>
      (
        (c.count - 1).to_double() / (c.end - c.start),
        c.signal,
        sampling_method(c),
      )
    None => (a.p.get("fs").number(), "", "")
  }
  {
    sndr: a.sndr,
    sfdr: a.sfdr,
    snr: a.snr,
    enob: a.enob,
    thd: a.thd,
    fin: a.tones[0].freq,
    peak: a.peak,
    level: a.tones[0].db,
    notes: notes[:].join(" / "),
    clip: a.clip,
    unstable: a.stability.warnings.length() > 0,
    fs,
    signal,
    acquisition,
  }
}
