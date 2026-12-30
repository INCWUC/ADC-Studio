///|
pub(all) struct InputData {
  name : String
  cols : FixedArray[InputColumn]
  format : String
  notices : FixedArray[String]
}

///|
pub(all) struct CaptureRecord {
  format : String
  requested : String
  settings : ImportPlan
  signal : String
  channels : FixedArray[String]
  clock : String?
  axis : String
  start : Double
  end : Double
  deltaPct : Double
  minPeriod : Double
  maxPeriod : Double
  rawCount : Int32
  count : Int32
  warnings : FixedArray[String]
  maxGap : Double
  near : Int32
  timeColumn : String?
}

///|
pub(all) struct SamplePreview {
  start : Int32
  flags : FixedArray[@wave.Flag]
  meta : CaptureRecord
  fs : Double
  n : Int32
  minimum : Double
  maximum : Double
  dc : Double
  clip : Int32
  points : FixedArray[@wave.Point]
  trace : PreviewTrace
}

///|
pub(all) struct PreviewTrace {
  time : FixedArray[Double]
  value : FixedArray[Double]
  step : Bool
  approx : Bool
  left : Double
  right : Double
  clockStep : Bool
  clockTime : FixedArray[Double]
  clockValue : FixedArray[Double]
  events : FixedArray[Double]
  level : Double
  units : String
  label : String
}

///|
pub(all) struct TraceParameters {
  n : Int32
  fs : Double
  osr : Double
  start : Int32
  win : String
  nh : Int32
}

///|
pub(all) struct DecodedSource {
  name : String
  samples : FixedArray[Double]
  times : FixedArray[Double]
  bits : Int32?
  capture : CaptureRecord
  note : String
  params : TraceParameters
}

///|
pub(all) struct Extracted {
  source : DecodedSource
  previewAt : (Double) -> SamplePreview
}

///|
/// The import record has a superset of the numerical sampling plan.
/// Keep it intact as fixture metadata, including the user's chosen columns.
fn ImportPlan::sampling_plan(s : ImportPlan) -> @wave.SamplePlan {
  {
    sampling: s.sampling,
    mode: s.mode,
    bits: s.bits,
    fs: s.fs,
    skip: s.skip,
    stride: s.stride,
    phaseSec: s.phaseSec,
    threshold: s.threshold,
    falling: s.falling,
    logic: s.logic,
    twos: s.twos,
    offset: s.offset,
    normalizedBy: s.normalizedBy,
  }
}

///|
fn as_input_trace(
  w : SelectedWave,
  channels : FixedArray[ChannelMeta],
) -> @wave.Trace {
  let c = channels[w.id]
  {
    name: w.name,
    t: w.t.unwrap_or([]),
    v: w.v,
    scale: w.scale,
    hold: w.hold,
    low: c.min,
    high: c.max,
  }
}

///|
fn capture_preview_at(
  source : DecodedSource,
  result : @wave.Capture,
  traces : FixedArray[@wave.Trace],
  clock : @wave.Trace?,
  p : @wave.SamplePlan,
  position : Double,
) -> SamplePreview {
  let range = result.preview_range(position).unwrap()
  let left = range.left
  let right = range.right
  let samples = preview(
    traces,
    p,
    clock is Some(_),
    result.timing,
    result.values.samples,
    range.start,
    left,
    right,
    result.coverage.tolerance,
  )
  let preview_clock : @wave.TracePreview = match clock {
    Some(c) => @wave.envelope(c, left, right)
    None => { time: [], value: [], }
  }
  let v = result.values
  let signal : PreviewTrace = {
    time: samples.time,
    value: samples.value,
    step: samples.step,
    approx: samples.approx,
    left,
    right,
    clockStep: match clock {
      Some(c) => c.hold
      None => false
    },
    clockTime: preview_clock.time,
    clockValue: preview_clock.value,
    events: samples.events,
    level: p.threshold,
    units: if source.bits is Some(_) {
      "code"
    } else {
      "V"
    },
    label: traces[0].name,
  }
  {
    start: range.start,
    flags: result.flags,
    meta: source.capture,
    fs: result.timing.fs,
    n: source.params.n,
    minimum: v.minimum,
    maximum: v.maximum,
    dc: v.dc,
    clip: v.clip,
    points: samples.points,
    trace: signal,
  }
}

///|
extern "js" fn invalid_input(issue : String) -> Unit =
  #| message=>{throw new Error(message)}

///|
fn plan_fields(p : ImportPlan) -> Field = "%identity"

///|
extern "js" fn set_search(p : TraceParameters, search : String) -> Unit =
  #| (p,search)=>{p.search=search}

///|
priv struct ResolvedInput {
  traces : FixedArray[@wave.Trace]
  ids : FixedArray[Int32]
  clock : @wave.Trace?
  plan : @wave.SamplePlan
}

///|
/// Keep the resolved time axes and decoded word buffers across every
/// phase. Only the trigger offset changes during a sweep.
fn resolve_input(
  data : InputData,
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
) -> ResolvedInput {
  let raw = plan_fields(s)
  if !raw.get("bits").integer() {
    invalid_input("位宽需要在 1 到 24 bit 之间。")
  }
  if !raw.integers(["skip", "stride"]) {
    invalid_input(
      "跳过点数需为非负整数，边沿间隔需为正整数。",
    )
  }
  let p = s.sampling_plan()
  let ids = signal_ids(channels, s)
  let issue = @wave.check_selection(p, ids, s.clock)
  if issue != "" {
    invalid_input(issue)
  }
  let traces = FixedArray::makei(ids.length(), fn(i) {
    as_input_trace(signal_wave(data.cols, channels, s, ids[i], false), channels)
  })
  let clock = if s.sampling == "edge" {
    Some(
      as_input_trace(
        signal_wave(data.cols, channels, s, s.clock, true),
        channels,
      ),
    )
  } else {
    None
  }
  { traces, ids, clock, plan: p, }
}

///|
#export_name("extractWave")
pub fn extract_wave(
  data : InputData,
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
  orders : Int32,
  requested : String,
  format_label : String,
) -> Extracted {
  let { traces, ids, clock, plan: p, } = resolve_input(data, channels, s)
  let main = traces[0]
  let options : CaptureOptions = {
    ids,
    channels,
    notices: data.notices,
    time: s.time,
    n: s.n,
    first: s.startSec.number(),
    last: s.endSec.number(),
    has_first: s.startSec.kind() == "number",
    has_last: s.endSec.kind() == "number",
  }
  let output = capture_data(traces, clock.unwrap_or(main), p, options)
  let result = output.data
  let timing = result.timing
  let values = result.values
  let count = timing.times.length()
  let meta : CaptureRecord = {
    format: data.format,
    requested,
    settings: s,
    signal: output.signal,
    channels: output.channels,
    clock: match clock {
      Some(c) => Some(c.name)
      None => None
    },
    axis: output.axis,
    start: timing.times[0],
    end: timing.times[count - 1],
    deltaPct: timing.deltaPct,
    minPeriod: timing.minPeriod,
    maxPeriod: timing.maxPeriod,
    rawCount: main.v.length(),
    count,
    warnings: output.warnings,
    maxGap: values.maxGap,
    near: values.near,
    timeColumn: if s.time >= 0 && s.time < data.cols.length() {
      Some(data.cols[s.time].name)
    } else {
      None
    },
  }
  set_method(meta, output.description)
  let params : TraceParameters = {
    n: output.n,
    fs: timing.fs,
    osr: s.osr,
    start: 0,
    win: s.win,
    nh: orders,
  }
  if s.osr > 1.0 {
    set_search(params, "band")
  }
  let source : DecodedSource = {
    name: data.name,
    samples: values.samples,
    times: timing.times,
    bits: if s.mode is ("volt" | "diff") {
      None
    } else {
      Some(s.bits)
    },
    capture: meta,
    note: format_label + " · " + output.signal + " · " + output.description,
    params,
  }
  // Keep traces in the worker. Only the selected preview is materialized.
  {
    source,
    previewAt: fn(pos) {
      capture_preview_at(source, result, traces, clock, p, pos)
    },
  }
}

///|
#export_name("transitionCounts")
pub fn selected_transitions(
  data : InputData,
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
  times : FixedArray[Double],
  start : Double,
  step : Double,
  hits : FixedArray[UInt32],
) -> Unit {
  let p = s.sampling_plan()
  for id in signal_ids(channels, s) {
    let selected = signal_wave(data.cols, channels, s, id, false)
    if selected.t is None {
      invalid_input(
        "重采样需要每条波形的时间轴，请选择时间列。",
      )
    }
    @wave.count_transitions(
      as_input_trace(selected, channels),
      p,
      times,
      start,
      step,
      hits,
    )
  }
}

///|
/// Preserve the public JSON key reserved by the MoonBit parser.
extern "js" fn set_method(meta : CaptureRecord, description : String) -> Unit =
  #| (meta,description)=>{meta.method=description}
