///|
#export_name("delayCount")
pub fn count(o : @bench.Scan) -> Int32 {
  @bench.delay_count(o)
}

///|
#export_name("choosePlateau")
pub fn choose(
  rows : FixedArray[@bench.DelayRow],
  tolerance : Double,
  digital : Bool,
) -> @bench.Plateau? {
  @bench.plateau(rows, tolerance, digital)
}

///|
extern "js" fn delay_error(message : String) -> @bench.DelayResult =
  #| message=>{throw new Error(message)}

///|
fn range_endpoint(v : Field) -> Double? {
  if v.kind() == "number" {
    Some(v.number())
  } else {
    None
  }
}

///|
#export_name("sweepWave")
pub fn sweep_wave(
  data : InputData,
  channels : FixedArray[ChannelMeta],
  c : CaptureRecord,
  parameters : Field,
  scan : @bench.Scan,
  progress : (Int32) -> Unit,
) -> @bench.DelayResult {
  let s = c.settings
  let d = parameter_draft(parameters)
  let window = parameters.get("win").string()
  let issue = fft_issue(d, 2097152)
  if issue != "" {
    return delay_error(issue)
  }
  let spectrum : @dsp.SpectrumConfig = {
    n: d.n.to_int(),
    fs: d.fs,
    osr: d.osr,
    window,
    orders: d.nh.to_int(),
    frames: d.frames.to_int(),
    guard_bins: d.dcBins.to_int(),
    radius: d.radius.to_int(),
    search: match parameters.get("search").string() {
      "manual" => Manual(d.fin)
      "band" => InBand
      _ => Full
    },
  }
  let prepared = resolve_input(data, channels, s)
  let input : @bench.DelayInput = {
    signals: prepared.traces,
    clock: prepared.clock,
    settings: prepared.plan,
    first: range_endpoint(s.startSec),
    last: range_endpoint(s.endSec),
    origin: c.start - s.phaseSec,
    min_period: c.minPeriod,
    start: d.start.to_int(),
    spectrum,
  }
  match
    input.run(scan, progress, capture_message, fn(rows, df) {
      frame_stats(rows, df).warnings[:].join("，")
    }) {
    Ok(result) => result
    Err(msg) => delay_error(msg)
  }
}

///|
#export_name("grade")
pub fn grade(
  v : @bench.Limits,
  clip : Int32,
  unstable : Bool,
  limits : @bench.Limits,
) -> String {
  @bench.grade(v, clip, unstable, limits)
}

///|
#export_name("statistics")
pub fn stats(x : FixedArray[Double]) -> @bench.BatchStats {
  @bench.statistics(x)
}
