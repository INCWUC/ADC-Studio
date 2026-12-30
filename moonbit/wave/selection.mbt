///|
/// Indices refer to the original file, in order of decreasing bit
/// significance or positive then negative differential input. Set time
/// to -2 for independent axes, -1 for uniform rows, or a column index.
pub(all) struct Selection {
  ids : FixedArray[Int32]
  clock : Int32
  time : Int32
  scale : Double
  linear : Bool
  plan : SamplePlan
}

///|
pub(all) struct Prepared {
  traces : FixedArray[Trace]
  ids : FixedArray[Int32]
  clock : Trace?
  plan : SamplePlan
}

///|
/// Nominal Hz is used when no time stamps are supplied and for uniform
/// grid resampling. Edge-triggered capture estimates the measured rate.
pub fn Recommendation::selection(
  r : Recommendation,
  nominal_hz : Double,
) -> Selection {
  {
    ids: channel_ids(r.mode, r.index, r.minus, true, r.mapping),
    clock: r.clock,
    time: r.time,
    scale: 0.0,
    linear: true,
    plan: {
      sampling: r.sampling,
      mode: r.mode,
      bits: r.bits,
      fs: nominal_hz,
      skip: 0,
      stride: 1,
      phaseSec: 0,
      threshold: r.threshold,
      falling: false,
      logic: r.logic,
      twos: false,
      offset: 0,
      normalizedBy: 1,
    },
  }
}

///|
pub fn Column::hint(c : Column, stats : ChannelStats) -> ChannelHint {
  {
    name: c.name,
    kind: c.kind,
    n: c.v.length(),
    axis: c.clock,
    min: stats.min,
    max: stats.max,
    fs: stats.fs,
    binary: c.binary.length() > 0,
    binary_width: Int32::max(c.binary_width, 0),
    packed: c.packed,
  }
}

///|
pub fn Wave::suggest(self : Wave, nominal_hz : Double) -> Selection? {
  if !nominal_hz.is_finite() || nominal_hz < 0.001 || nominal_hz > 1.0e14 {
    return None
  }
  let hints = FixedArray::makei(self.cols.length(), fn(i) {
    let c = self.cols[i]
    c.hint(channel_stats(c.v, c.kind == "time", c.scale))
  })
  match recommend(hints) {
    None => None
    Some(r) => Some(r.selection(nominal_hz))
  }
}

///|
/// Resolve once before repeated delay trials. An interactive importer may
/// supply already computed extrema to avoid a second pass over long traces.
pub fn Selection::prepare(
  self : Selection,
  cols : FixedArray[Column],
  extrema? : (Int32) -> (Double, Double),
) -> Prepared raise CaptureError {
  let p = self.plan
  let ids = self.ids
  if !(p.sampling is ("rows" | "grid" | "edge")) ||
    !(p.mode
    is ("bits" | "binary" | "hex" | "signed" | "unsigned" | "volt" | "diff")) {
    raise Configuration("无法识别信号或取样类型。")
  }
  let issue = check_selection(p, ids, self.clock)
  if issue != "" {
    raise Configuration(issue)
  }
  if p.mode == "diff" && ids.length() != 2 {
    raise Configuration("差分电压需要正负两列信号。")
  }
  if p.mode != "bits" && p.mode != "diff" && ids.length() != 1 {
    raise Configuration("请选择一列信号。")
  }
  if !self.scale.is_finite() || self.scale < 0.0 || !p.phaseSec.is_finite() {
    raise Configuration("请检查时间单位和取样延时。")
  }
  fn resolve(id : Int32, clock : Bool) -> Trace raise CaptureError {
    if id < 0 || id >= cols.length() {
      if clock {
        raise Configuration(
          "请选择 CLK 或 EOC 作为取样时钟。若文件没有时钟列，请使用固定采样率。",
        )
      }
      raise Configuration(
        "请选择有效的信号列，信号与时间列不能相同。",
      )
    }
    let c = cols[id]
    let axis = if self.time == -2 { c.clock } else { self.time }
    if axis == id || axis >= cols.length() || axis < -1 {
      raise Configuration(
        "请选择有效的信号列，信号与时间列不能相同。",
      )
    }
    let time = if axis < 0 { None } else { Some(cols[axis]) }
    let (low, high) = match extrema {
      Some(get) => get(id)
      None => {
        let stat = channel_stats(c.v, false, 1)
        (stat.min, stat.max)
      }
    }
    match c.trace(time, p.mode, self.scale, self.linear, clock, low, high) {
      Err(message) => raise Configuration(message)
      Ok(t) => t
    }
  }
  let traces : Array[Trace] = []
  for i in ids {
    traces.push(resolve(i, false))
  }
  let clock = if p.sampling == "edge" {
    Some(resolve(self.clock, true))
  } else {
    None
  }
  { traces: FixedArray::from_array(traces[:]), ids, clock, plan: p, }
}

///|
pub fn Prepared::sample(
  self : Prepared,
  start? : Double,
  end? : Double,
) -> Capture raise CaptureError {
  capture(self.traces, self.clock, self.plan, start, end)
}
