///|
/// Shape of a column decoded by the text or MAT readers. Absent
/// alternatives remain distinct from a numeric column full of zeroes.
pub(all) struct InputColumn {
  name : String
  kind : String?
  unit : String?
  v : FixedArray[Double]
  scale : Field
  clockOf : Int32?
  binary : FixedArray[Double]?
  binaryWidth : Int32?
  hex : FixedArray[Double]?
  packedWidth : Int32?
}

///|
fn InputColumn::column(c : InputColumn) -> @wave.Column {
  let scale = c.scale.number()
  {
    name: c.name,
    kind: c.kind.unwrap_or("real"),
    unit: c.unit.unwrap_or(""),
    clock: c.clockOf.unwrap_or(-1),
    scale: if scale.is_finite() && scale != 0.0 {
      scale
    } else {
      1.0
    },
    v: c.v,
    binary: c.binary.unwrap_or([]),
    binary_width: c.binaryWidth.unwrap_or(0),
    hex: c.hex.unwrap_or([]),
    packed: c.packedWidth.unwrap_or(0),
  }
}

///|
extern "js" fn optional_rate(v : Double) -> Field =
  #| v=>v||null

///|
#export_name("channelInfo")
pub fn channel_info(c : InputColumn, id : Int32) -> ChannelMeta {
  let w = c.column()
  let scale = w.scale
  let n = w.v.length()
  let stat = @wave.channel_stats(w.v, w.kind == "time", scale)
  {
    id,
    name: w.name,
    n,
    kind: c.kind,
    unit: w.unit,
    axis: w.clock,
    scale,
    min: stat.min,
    max: stat.max,
    fs: optional_rate(stat.fs),
    first: if n > 0 {
      w.v[0] * scale
    } else {
      @double.not_a_number
    },
    last: if n > 0 {
      w.v[n - 1] * scale
    } else {
      @double.not_a_number
    },
    bad: stat.bad,
    duplicates: stat.duplicates,
  }
}

///|
extern "js" fn null_field() -> Field =
  #| ()=>null

///|
pub(all) struct ImportPlan {
  mode : String
  index : Int32
  minus : Int32
  bits : Int32
  mapping : FixedArray[Int32]
  clock : Int32
  sampling : String
  time : Int32
  logic : Double
  threshold : Double
  msb : Bool
  twos : Bool
  normalizedBy : Double
  offset : Double
  scale : Double
  fs : Double
  startSec : Field
  endSec : Field
  phaseSec : Double
  skip : Int32
  falling : Bool
  stride : Int32
  linear : Bool
  n : Int32
  osr : Double
  win : String
}

///|
pub(all) struct ChannelList {
  channels : FixedArray[ChannelMeta]
  buses : FixedArray[@wave.Bus]
  initial : ImportPlan
}

///|
#export_name("describeChannels")
pub fn describe_channels(
  cols : FixedArray[InputColumn],
  fs : Double,
  win : String,
) -> ChannelList? {
  let channels = FixedArray::makei(cols.length(), fn(i) {
    channel_info(cols[i], i)
  })
  let hints : FixedArray[@wave.ChannelHint] = FixedArray::makei(cols.length(), fn(
    i,
  ) {
    let c = channels[i]
    let rate = if c.fs.kind() == "number" { c.fs.number() } else { 0.0 }
    cols[i]
    .column()
    .hint({
      min: c.min,
      max: c.max,
      fs: rate,
      bad: c.bad,
      duplicates: c.duplicates,
    })
  })
  guard @wave.recommend(hints) is Some(r) else { return None }
  let initial : ImportPlan = {
    mode: r.mode,
    index: r.index,
    minus: r.minus,
    bits: r.bits,
    mapping: r.mapping,
    clock: r.clock,
    sampling: r.sampling,
    time: r.time,
    logic: @format.significant(r.logic, 6),
    threshold: @format.significant(r.threshold, 6),
    msb: true,
    twos: false,
    normalizedBy: 1,
    offset: 0,
    scale: 0,
    fs,
    startSec: null_field(),
    endSec: null_field(),
    phaseSec: 0,
    skip: 0,
    falling: false,
    stride: 1,
    linear: true,
    n: 0,
    osr: 1,
    win,
  }
  Some({ channels, buses: r.buses, initial, })
}

///|
#export_name("signalIds")
pub fn signal_ids(
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
) -> FixedArray[Int32] {
  let mapping = if s.mode == "bits" && s.mapping.length() == 0 {
    let time = FixedArray::makei(channels.length(), fn(i) {
      channels[i].kind is Some("time")
    })
    @wave.indexed_bits(time, s.index, s.bits)
  } else {
    s.mapping
  }
  @wave.channel_ids(s.mode, s.index, s.minus, s.msb, mapping)
}

///|
#export_name("timeAxis")
pub fn time_axis(
  channels : FixedArray[ChannelMeta],
  requested : Int32,
  id : Int32,
) -> Int32 {
  if requested != -2 {
    return requested
  }
  if id >= 0 && id < channels.length() {
    channels[id].axis
  } else {
    -1
  }
}

///|
pub(all) struct SelectedWave {
  id : Int32
  axisId : Int32
  name : String
  v : FixedArray[Double]
  t : FixedArray[Double]?
  scale : Double
  hold : Bool
  start : Double
  end : Double
}

///|
extern "js" fn signal_issue(message : String) -> SelectedWave =
  #| s=>{throw Error(s)}

///|
#export_name("signalWave")
pub fn signal_wave(
  cols : FixedArray[InputColumn],
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
  id : Int32,
  clock : Bool,
) -> SelectedWave {
  match select_wave(cols, channels, s, id, clock) {
    Ok(w) => w
    Err(msg) => signal_issue(msg)
  }
}

///|
fn select_wave(
  cols : FixedArray[InputColumn],
  channels : FixedArray[ChannelMeta],
  s : ImportPlan,
  id : Int32,
  clock : Bool,
) -> Result[SelectedWave, String] {
  let axis = time_axis(channels, s.time, id)
  if id < 0 || id >= cols.length() || id >= channels.length() || id == axis {
    if clock && (id < 0 || id >= cols.length()) {
      return Err(
        "请选择 CLK 或 EOC 作为取样时钟。若文件没有时钟列，请使用固定采样率。",
      )
    }
    return Err(
      "请选择有效的信号列，信号与时间列不能相同。",
    )
  }
  let time = if axis >= 0 && axis < cols.length() {
    Some(cols[axis].column())
  } else {
    None
  }
  let c = channels[id]
  match
    cols[id]
    .column()
    .trace(time, s.mode, s.scale, s.linear, clock, c.min, c.max) {
    Err(msg) => Err(msg)
    Ok(t) => {
      let timed = t.t.length() > 0
      let last = t.v.length() - 1
      Ok({
        id,
        axisId: axis,
        name: t.name,
        v: t.v,
        t: if timed {
          Some(t.t)
        } else {
          None
        },
        scale: t.scale,
        hold: t.hold,
        start: if timed {
          t.t[0] * t.scale
        } else {
          0.0
        },
        end: if timed {
          t.t[last] * t.scale
        } else {
          last.to_double() / s.fs
        },
      })
    }
  }
}
