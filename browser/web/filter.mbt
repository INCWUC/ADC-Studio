///|
fn filter_issue(e : @dsp.FirError) -> String {
  match e {
    InvalidFilter => "抽取设置不合法。"
    UnsetFactor => "请先确定抽取倍率。"
    IncompletePeriod =>
      "周期延拓要求点数能被倍率整除，请调整 FFT 点数或改用有效区间。"
    ShortRecord(n) =>
      "抽取后不足 64 点。此设置至少需要 " +
      @format.thousands(n.to_double()) +
      " 个输入样本，请增加点数或降低倍率。"
    LowRate => "抽取后的采样率小于 0.001 Hz。"
    InvalidTimes =>
      "输出时间精度不足，请将输入时间轴平移至零附近。"
  }
}

///|
fn checked_filter(v : Field) -> @dsp.FirPlan {
  if !valid_filter_fields(v) {
    invalid_input(filter_issue(InvalidFilter))
  }
  filter_model(v)
}

///|
#export_name("actualPlan")
pub fn actual_plan(p : @dsp.FirPlan, osr : Double) -> @dsp.FirPlan {
  p.resolve(osr)
}

///|
extern "js" fn decimation_error(message : String) -> @dsp.Decimation =
  #| message=>{throw new Error(message)}

///|
#export_name("decimate")
pub fn decimate(
  input : FixedArray[Double],
  settings : Field,
) -> @dsp.Decimation {
  match checked_filter(settings).run(input) {
    Ok(y) => y
    Err(e) => decimation_error(filter_issue(e))
  }
}

///|
pub(all) struct FilterInput {
  x : FixedArray[Double]
  p : Field
  fs : Double
  start : Double
  name : String
  win : String
  fin : Double
  nh : Int32
}

///|
priv struct FilteredSource {
  name : String
  samples : FixedArray[Double]
  times : FixedArray[Double]
  note : String
  params : TraceParameters
}

///|
fn filtered_source(v : FilteredSource) -> SourceData = "%identity"

///|
extern "js" fn set_frequency(p : TraceParameters, fin : Double) -> Unit =
  #| (p,fin)=>{p.fin=fin}

///|
fn filter_name(name : String, factor : Int32) -> String {
  let base = if name.rev_find(".") is Some(i) &&
    i + 1 < name.length() &&
    !name[i:].contains("/") {
    name[:i].to_owned()
  } else {
    name
  }
  base + "_FIRx" + factor.to_string() + ".csv"
}

///|
pub(all) struct FilterResult {
  a : Review
  counts : FixedArray[Int32]
  first : Int32
  inBand : Bool
  response : @dsp.FirResponse
}

///|
extern "js" fn filter_error(message : String) -> FilterResult =
  #| message=>{throw new Error(message)}

///|
/// The returned analysis and its source share the exact same settings.
/// Keep fin absent for automatic peak searches in saved projects.
#export_name("filterRecord")
pub fn filter_record(input : FilterInput) -> FilterResult {
  let p = checked_filter(input.p)
  let filtered = match
    p.filter(input.x, input.fs, input.start, input.win, input.fin) {
    Ok(result) => result
    Err(e) => return filter_error(filter_issue(e))
  }
  let data = filtered.data
  let params : TraceParameters = {
    fs: filtered.rate_hz,
    n: data.samples.length(),
    start: 0,
    osr: filtered.osr,
    win: filtered.window,
    nh: input.nh,
  }
  if filtered.in_band {
    set_search(params, "manual")
    set_frequency(params, input.fin)
  } else {
    set_search(params, "band")
  }
  let source = filtered_source({
    name: filter_name(input.name, p.factor),
    samples: data.samples,
    times: filtered.times,
    note: "多级 2× 半带 FIR · 每级 " +
    p.taps.to_string() +
    " 抽头 · " +
    (if p.cyclic { "周期延拓" } else { "裁去瞬态" }) +
    " · 时间已补偿群延迟",
    params,
  })
  {
    a: analyze_record(source, source.params),
    counts: data.counts,
    first: data.first,
    inBand: filtered.in_band,
    response: @dsp.fir_response(p).unwrap(),
  }
}
