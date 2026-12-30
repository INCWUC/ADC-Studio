///|
#export_name("scopeLower")
pub fn scope_lower(lane : @wave.Lane, t : Double, after : Bool) -> Int32 {
  lane.lower(t, after)
}

///|
#export_name("laneValue")
pub fn lane_value(lane : @wave.Lane, t : Double) -> Double {
  lane.value(t)
}

///|
#export_name("observedMargins")
pub fn observed_margins(
  lanes : FixedArray[@wave.Lane],
  t : Double,
) -> FixedArray[Double] {
  @wave.margins(lanes, t)
}

///|
#export_name("displayIndices")
pub fn display_indices(
  lane : @wave.Lane,
  lo : Double,
  hi : Double,
  w : Double,
) -> FixedArray[Int32] {
  @wave.display_indices(lane, lo, hi, w)
}

///|
extern "js" fn invalid_alignment(message : String) -> FixedArray[@wave.Aligned] =
  #| (message) => {throw new Error(message)}

///|
pub(all) struct AlignmentSettings {
  clk : Int32
  vp : Int32
  vn : Int32
  bit : Int32
  level : Double
  delay : Double
  skip : Int32
  fall : Bool
}

///|
#export_name("alignTrace")
pub fn align_trace(
  data : InputData,
  s : AlignmentSettings,
  n : Int32,
) -> FixedArray[@wave.Aligned] {
  if !fields_of(s).integers(["clk", "vp", "vn", "bit", "skip"]) {
    return invalid_alignment("请检查信号列及对应的单调时间轴。")
  }
  let cols = FixedArray::makei(data.cols.length(), fn(i) {
    data.cols[i].column()
  })
  match
    @wave.align_columns(
      cols,
      { clk: s.clk, vp: s.vp, vn: s.vn, bit: s.bit, },
      n,
      s.skip,
      s.fall,
      s.level,
      s.delay * 1.0e-9,
    ) {
    Ok(rows) => rows
    Err(e) => invalid_alignment(e)
  }
}

///|
#export_name("switching")
pub fn switching(
  a : @sar.Network,
  s : String,
  input : Double,
  record : Bool,
) -> @sar.Switching {
  @sar.switching(a, s, input, record)
}

///|
pub(all) struct DisplayChannel {
  name : String
  id : Int32
  t : FixedArray[Double]?
  v : FixedArray[Double]
  scale : Double
  unit : String
  hold : Bool
  bus : Bool
  digital : Bool
  threshold : Double
}

///|
/// Optional channels can be unavailable in plots with mixed time axes.
/// Never silently drop an invalid channel used by the selected conversion.
#export_name("scopeChannels")
pub fn scope_channels(
  data : InputData,
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
) -> FixedArray[DisplayChannel] {
  let metadata : FixedArray[@wave.LaneMetadata] = FixedArray::makei(
    channels.length(),
    fn(i) {
      let c = channels[i]
      {
        id: c.id,
        name: c.name,
        unit: c.unit,
        n: c.n,
        kind: c.kind.unwrap_or("real"),
      }
    },
  )
  let list = @wave.lane_plan(
    metadata,
    signal_ids(channels, s),
    s.mode,
    s.time,
    s.clock,
    s.sampling == "edge",
  )
  let lanes : Array[DisplayChannel] = []
  for c in list {
    match select_wave(data.cols, channels, s, c.id, !c.main) {
      Err(_) =>
        if c.required {
          invalid_input(
            "无法对齐通道 " + c.name + "，请检查时间轴。",
          )
        }
      Ok(w) => {
        if w.t is None && s.sampling != "rows" {
          continue
        }
        lanes.push({
          name: c.name,
          id: c.id,
          t: w.t,
          v: w.v,
          scale: if w.t is Some(_) {
            w.scale
          } else {
            1.0 / s.fs
          },
          unit: c.unit,
          hold: w.hold || c.bus,
          bus: c.bus,
          digital: c.digital,
          threshold: if c.main && s.mode == "bits" {
            s.logic
          } else {
            @double.not_a_number
          },
        })
      }
    }
  }
  FixedArray::from_array(lanes[:])
}

///|
pub(all) struct SampleChannel {
  name : String
  id : Int32
  scale : Double
  t : FixedArray[Double]?
  v : FixedArray[Double]
  bus : Bool
  hold : Bool
  unit : String
}

///|
#export_name("outputLane")
pub fn output_lane(source : SourceData, fs : Double) -> SampleChannel {
  let bits = source.bits.unwrap_or(0)
  let digital = bits > 0
  {
    name: if digital {
      "DOUT · 取样"
    } else {
      "ADC · 取样"
    },
    id: -1,
    scale: if source.times is Some(_) {
      1.0
    } else {
      1.0 / fs
    },
    t: source.times,
    v: @wave.output_values(source.samples, bits),
    bus: digital,
    hold: digital,
    unit: if digital {
      "code"
    } else {
      "FS"
    },
  }
}

///|
#export_name("scopeWindow")
pub fn scope_window(
  lane : @wave.Lane,
  start : Int32,
  fs : Double,
  edge : Bool,
) -> @wave.Interval? {
  lane.initial_window(start, fs, edge)
}
