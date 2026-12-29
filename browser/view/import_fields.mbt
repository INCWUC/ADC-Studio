///|
pub(all) struct ImportColumn {
  id : Int32
  name : String
  kind : String
  axis : Int32
  n : Int32
  scale : Double
  unit : String
  min : Double
  max : Double
  fs : Double
}

///|
pub(all) struct ImportSettings {
  mode : String
  index : Int32
  minus : Int32
  bits : Int32
  logic : Double
  msb : Bool
  twos : Bool
  normalizedBy : Double
  offset : Double
  mapping : FixedArray[Int32]
  time : Int32
  scale : Double
  fs : Double
  sampling : String
  startSec : Double
  endSec : Double
  phaseSec : Double
  skip : Int32
  clock : Int32
  threshold : Double
  falling : Bool
  stride : Int32
  linear : Bool
  n : Int32
  osr : Double
  win : String
}

///|
pub(all) struct CaptureFields {
  columns : FixedArray[ImportColumn]
  buses : FixedArray[@wave.Bus]
  settings : ImportSettings
  modes : FixedArray[OptionItem]
  sampling : FixedArray[OptionItem]
  windows : FixedArray[OptionItem]
  time_units : FixedArray[OptionItem]
  change : (@r.Props) -> Unit
  reset : () -> Unit
}

///|
priv struct TimeBox {
  label : String
  placeholder : String
  scale : Double
  suffix : String
  seconds : Double
  change : (@r.Props) -> Unit
  key_name : String
}

///|
fn rounded(v : Double) -> Double {
  @format.significant(v, 12)
}

///|
fn optional_time(o : TimeBox) -> @r.Node {
  let current = if o.seconds.is_finite() {
    decimal(rounded(o.seconds / o.scale))
  } else {
    ""
  }
  let editing = @r.use_ref(false)
  let (draft, write) = @r.use_state(current)
  @r.sync(current, fn() { if !editing.current { write(current) } })
  fn update(e : @r.Event) -> Unit {
    let x = e.value()
    write(x)
    let value = if x == "" {
      attrs().set(o.key_name, @r.empty())
    } else {
      attrs().set(o.key_name, numeric_value(x) * o.scale)
    }
    (o.change)(value)
  }
  let props = attrs()
    .set("type", "number")
    .set("step", "any")
    .set("aria-label", o.label)
    .set("placeholder", o.placeholder)
    .set("value", draft)
    .set("onFocus", fn() { editing.current = true })
    .set("onBlur", fn() {
      editing.current = false
      write(current)
    })
    .set("onChange", update)
  input_group(
    o.label,
    h("label", cls("numberbox"), [
      h("input", props, []),
      plain("span", o.suffix),
    ]),
  )
}

///|
fn optional_select(
  label : String,
  id : Int32,
  items : FixedArray[OptionItem],
  change : (Int32) -> Unit,
) -> @r.Node {
  choice(
    items,
    id.to_string(),
    label,
    fn(value) { change(numeric_value(value).to_int()) },
    false,
  )
}

///|
fn optional_items(options : FixedArray[OptionItem]) -> FixedArray[OptionItem] {
  FixedArray::makei(options.length() + 1, fn(i) {
    if i == 0 {
      { value: "-1", label: "请选择", }
    } else {
      options[i - 1]
    }
  })
}

///|
priv struct ColumnChoices {
  signals : FixedArray[OptionItem]
  all : FixedArray[OptionItem]
  different_axes : Bool
}

///|
/// Disambiguate repeated column names with 1-based labels. Keep ids tied
/// to the original file when time columns are omitted from a selector.
fn column_choices(cols : FixedArray[ImportColumn]) -> ColumnChoices {
  let names : Map[String, Int32] = Map([])
  for c in cols {
    names[c.name] = names.get_or_default(c.name, 0) + 1
  }
  let signals : Array[OptionItem] = []
  let all : Array[OptionItem] = []
  let axes : Map[Int32, Bool] = Map([])
  for c in cols {
    let suffix = if names.get_or_default(c.name, 0) > 1 {
      " · 列 " + (c.id + 1).to_string()
    } else {
      ""
    }
    let item : OptionItem = { value: c.id.to_string(), label: c.name + suffix, }
    all.push(item)
    if c.kind != "time" {
      signals.push(item)
      axes[c.axis] = true
    }
  }
  {
    signals: FixedArray::from_array(signals[:]),
    all: FixedArray::from_array(all[:]),
    different_axes: axes.length() > 1,
  }
}

///|
fn import_options(
  io : CaptureFields,
  choices : ColumnChoices,
  manual : (Bool) -> Unit,
) -> @r.Node {
  let s = io.settings
  let main = io.columns[s.index]
  let diff = s.mode == "diff"
  let lanes = s.mode == "bits"
  let digital = s.mode != "volt" && !diff
  fn select_mode(mode : String) -> Unit {
    let mut mapping : FixedArray[Int32] = []
    if mode == "bits" {
      for bus in io.buses {
        if bus.complete {
          mapping = bus.bits
          break
        }
      }
    }
    let index = if mapping.length() > 0 { mapping[0] } else { s.index }
    let bits = if mapping.length() > 0 { mapping.length() } else { s.bits }
    (io.change)(
      attrs()
      .set("mode", mode)
      .set("index", index)
      .set("mapping", mapping)
      .set("bits", bits)
      .set("twos", false)
      .set("msb", true),
    )
    manual(false)
  }
  fn select_column(i : Int32) -> Unit {
    let c = io.columns[i]
    let analog = c.max > c.min && (c.min + c.max).is_finite()
    let time = if s.time == -2 || (s.time == -1 && main.axis < 0) {
      if c.axis >= 0 {
        -2
      } else {
        -1
      }
    } else {
      s.time
    }
    let logic = if analog { rounded((c.min + c.max) / 2.0) } else { s.logic }
    let empty : FixedArray[Int32] = []
    (io.change)(
      attrs()
      .set("index", i)
      .set("time", time)
      .set("logic", logic)
      .set("mapping", empty),
    )
  }
  let title = if diff {
    "正端信号 P"
  } else if lanes {
    "起始位列"
  } else {
    "信号列"
  }
  let negative = if diff {
    let options = if s.minus == -1 {
      optional_items(choices.signals)
    } else {
      choices.signals
    }
    input_group(
      "负端信号 N",
      optional_select("负端信号", s.minus, options, fn(i) {
        (io.change)(attrs().set("minus", i))
      }),
    )
  } else {
    @r.empty()
  }
  let unit = if main.unit == "V" || diff { "V" } else { "" }
  let span = if digital {
    setting(
      "码字位宽",
      s.bits.to_double(),
      fn(v) {
        let patch = attrs().set("bits", v.to_int())
        if v.to_int() != s.bits {
          let blank : FixedArray[Int32] = []
          ignore(patch.set("mapping", blank))
        }
        (io.change)(patch)
      },
      unit="bit",
      min=1,
      max=24,
      step="1",
    )
  } else {
    let x = number_input(
      "满量程峰值",
      s.normalizedBy,
      fn(v) { (io.change)(attrs().set("normalizedBy", v)) },
      unit~,
      min=1.0e-15,
    )
    tipped_input(
      "满量程峰值", "与输入信号同单位。满量程差分信号 2 Vpp 对应峰值 1 V。带电压单位的列会换算为 V。",
      x,
    )
  }
  let encoding = if !digital {
    let x = number_input(
      "直流中点",
      s.offset,
      fn(v) { (io.change)(attrs().set("offset", v)) },
      unit~,
    )
    tipped_input(
      "直流中点", "归一化前减去此值。0–1 V 单端输出可填 0.5 V，满量程峰值填 0.5 V。",
      x,
    )
  } else if s.mode != "signed" {
    dropdown(
      "输出编码",
      [("0", "偏移二进制"), ("1", "二进制补码")],
      if s.twos {
        "1"
      } else {
        "0"
      },
      fn(v) { (io.change)(attrs().set("twos", v == "1")) },
    )
  } else {
    @r.empty()
  }
  let logic = if lanes {
    @r.fragment([
      setting(
        "高电平阈值",
        s.logic,
        fn(v) { (io.change)(attrs().set("logic", v)) },
        unit="V",
      ),
      h("div", attrs().set("style", attrs().set("alignSelf", "end")), [
        toggle("最高位在前 (MSB)", s.msb, fn(msb) {
          (io.change)(attrs().set("msb", msb))
        }),
      ]),
    ])
  } else {
    @r.empty()
  }
  div("capture-grid", [
    input_group(
      "信号格式",
      choice(io.modes, s.mode, "信号格式", select_mode, false),
    ),
    input_group(
      title,
      optional_select("信号列", s.index, choices.signals, select_column),
    ),
    negative,
    span,
    encoding,
    logic,
  ])
}

///|
fn bus_mapping(
  io : CaptureFields,
  choices : ColumnChoices,
  manual : Bool,
  edit : (Bool) -> Unit,
) -> @r.Node {
  let s = io.settings
  if s.mode != "bits" {
    return @r.empty()
  }
  let cols = io.columns
  let indices = if s.mapping.length() > 0 {
    s.mapping
  } else {
    @wave.indexed_bits(
      FixedArray::makei(cols.length(), fn(i) { cols[i].kind == "time" }),
      s.index,
      s.bits,
    )
  }
  let ids = @wave.channel_ids("bits", s.index, s.minus, s.msb, indices)
  let grouped = io.buses
    .iter()
    .any(fn(b) {
      if !b.complete || b.bits.length() != s.mapping.length() {
        return false
      }
      for i in 0..<b.bits.length() {
        if b.bits[i] != s.mapping[i] {
          return false
        }
      }
      true
    })
  let heading = (if grouped { "已按位号排序" } else { "位序设置" }) +
    " · " +
    ids.length().to_string() +
    " 位"
  let control = cls("plain")
    .set("aria-expanded", manual)
    .set("onClick", fn() { edit(!manual) })
  let button = h("button", control, [
    glyph("Binary"),
    txt(heading),
    wrap("span", [txt("检查映射"), glyph("ChevronDown")]),
  ])
  fn name(i : Int32) -> String {
    if i < 0 || i >= ids.length() || ids[i] < 0 || ids[i] >= cols.length() {
      return ""
    }
    cols[ids[i]].name
  }
  let text = plain(
    "p",
    "MSB　" + name(0) + "　→　" + name(ids.length() - 1) + "　LSB",
  )
  if !manual {
    return div("map-bits", [button, text])
  }
  let buttons = FixedArray::makei(io.buses.length(), fn(i) {
    let group = io.buses[i]
    fn restore() -> Unit {
      if group.complete {
        (io.change)(
          attrs()
          .set("index", group.bits[0])
          .set("bits", group.bits.length())
          .set("mapping", group.bits)
          .set("msb", true),
        )
      }
    }
    let props = attrs()
      .set("key", group.name)
      .set("disabled", !group.complete)
      .set("onClick", restore)
    let suffix = if group.complete {
      group.bits.length().to_string() + " bit"
    } else {
      "位号不全"
    }
    h("button", props, [txt(group.name + " · " + suffix)])
  })
  let buses = if buttons.length() > 0 {
    div("bus-choice", buttons)
  } else {
    @r.empty()
  }
  let options = optional_items(choices.signals)
  fn lane(j : Int32) -> Int32 {
    if j < indices.length() {
      indices[j]
    } else {
      -1
    }
  }
  let inputs = FixedArray::makei(s.bits, fn(i) {
    let label = "D" + (if s.msb { s.bits - 1 - i } else { i }).to_string()
    fn assign(v : Int32) -> Unit {
      let mapping = FixedArray::makei(s.bits, lane)
      mapping[i] = v
      let index = if mapping[0] >= 0 { mapping[0] } else { s.index }
      (io.change)(attrs().set("mapping", mapping).set("index", index))
    }
    let selector = optional_select(
      label + " 位信号",
      lane(i),
      options,
      assign,
    )
    h("label", attrs().set("key", i), [plain("b", label), selector])
  })
  div("map-bits", [button, text, buses, div("bit-assign", inputs)])
}

///|
fn unit_name(choices : FixedArray[OptionItem], scale : Double) -> String {
  for option in choices {
    if numeric_value(option.value) == scale {
      return option.label
    }
  }
  "s"
}

///|
fn timing_fields(io : CaptureFields, options : ColumnChoices) -> @r.Node {
  let s = io.settings
  let main = io.columns[s.index]
  let axis_id = if s.time == -2 { main.axis } else { s.time }
  let has_time = axis_id >= 0 && axis_id < io.columns.length()
  let axis = if has_time { io.columns[axis_id] } else { main }
  let row = s.sampling == "rows"
  let edge = s.sampling == "edge"
  let grid = s.sampling == "grid"
  let status = if has_time && axis.kind == "time" {
    let scale = if s.scale == 0.0 { axis.scale } else { s.scale }
    let text = if axis.fs > 0.0 {
      "等步长 · " + frequency(axis.fs * axis.scale / scale, digits=4)
    } else {
      "变步长 · " + ticks_text(axis.n) + " 点"
    }
    h("span", cls("time-status"), [txt(text)])
  } else {
    @r.empty()
  }
  let heading = div("capture-heading", [
    wrap("h3", [glyph("Clock3"), txt("采样设置")]),
    status,
  ])
  let labels = FixedArray::makei(io.sampling.length(), fn(i) {
    (io.sampling[i].value, io.sampling[i].label)
  })
  let source = segments(labels, s.sampling, fn(mode) {
    (io.change)(attrs().set("sampling", mode).set("phaseSec", 0))
  })
  let choices : Array[OptionItem] = []
  if main.axis >= 0 && main.axis < io.columns.length() {
    let name = if options.different_axes {
      "各自 X 列"
    } else {
      io.columns[main.axis].name
    }
    choices.push({ value: "-2", label: "自动 · " + name, })
  }
  choices.push({ value: "-1", label: "无 · 使用样本顺序", })
  for item in options.all {
    choices.push(item)
  }
  let times = optional_select(
    "时间列",
    s.time,
    FixedArray::from_array(choices[:]),
    fn(id) {
      let patch = attrs().set("time", id).set("scale", 0)
      if id == -1 {
        ignore(patch.set("sampling", "rows"))
      }
      (io.change)(patch)
    },
  )
  let units = if !has_time {
    @r.empty()
  } else {
    let values : FixedArray[OptionItem] = FixedArray::makei(
      io.time_units.length() + 1,
      fn(i) {
        if i == 0 {
          {
            value: "0",
            label: "自动 · " + unit_name(io.time_units, axis.scale),
          }
        } else {
          io.time_units[i - 1]
        }
      },
    )
    input_group(
      "时间单位",
      choice(
        values,
        decimal(s.scale),
        "时间单位",
        fn(v) { (io.change)(attrs().set("scale", numeric_value(v))) },
        false,
      ),
    )
  }
  let rate = if !has_time || grid {
    let caption = if grid { "目标采样率" } else { "采样频率" }
    let field = number_input(
      "导入采样频率",
      rounded(s.fs / 1.0e6),
      fn(v) { (io.change)(attrs().set("fs", v * 1.0e6)) },
      unit="MHz",
      min=1.0e-9,
      max=1.0e8,
    )
    tipped_input(
      caption, "请填 ADC 实际输出采样率，单位 MHz。", field,
    )
  } else {
    @r.empty()
  }
  let trigger = if edge {
    fn choose_clock(index : Int32) -> Unit {
      let patch = attrs().set("clock", index)
      if index >= 0 && index < io.columns.length() {
        let c = io.columns[index]
        let threshold = if c.max > c.min {
          rounded((c.max + c.min) / 2.0)
        } else {
          0.5
        }
        ignore(patch.set("threshold", threshold))
      }
      (io.change)(patch)
    }
    let clock = optional_select(
      "时钟信号",
      s.clock,
      optional_items(options.signals),
      choose_clock,
    )
    @r.fragment([
      input_group("时钟 / EOC", clock),
      dropdown(
        "触发方向",
        [("0", "上升沿"), ("1", "下降沿")],
        if s.falling {
          "1"
        } else {
          "0"
        },
        fn(v) { (io.change)(attrs().set("falling", v == "1")) },
      ),
      setting(
        "时钟阈值",
        s.threshold,
        fn(v) { (io.change)(attrs().set("threshold", v)) },
        unit="V",
      ),
    ])
  } else {
    @r.empty()
  }
  let delay = if row {
    @r.empty()
  } else {
    let title = if edge { "边沿相对延时" } else { "首点延时" }
    let help = if edge {
      "正数表示边沿之后，负数表示边沿之前。请选择输出已经稳定的时刻。"
    } else {
      "相对起始时间，后续每隔 1/Fs 取样。"
    }
    let field = number_input(
      "采样延时",
      rounded(s.phaseSec * 1.0e9),
      fn(v) { (io.change)(attrs().set("phaseSec", v * 1.0e-9)) },
      unit="ns",
      min=if grid { 0.0 } else { -1.0e12 },
    )
    tipped_input(title, help, field)
  }
  let stride = if edge {
    let field = number_input(
      "边沿间隔",
      s.stride.to_double(),
      fn(v) { (io.change)(attrs().set("stride", v.to_int())) },
      min=1,
      max=65536,
      step="1",
    )
    input_group("每隔 N 个边沿取样", field)
  } else {
    @r.empty()
  }
  let interp = if !row &&
    (s.mode == "bits" || s.mode == "volt" || s.mode == "diff") {
    let choices : FixedArray[OptionItem] = [
      { value: "1", label: "线性插值", },
      { value: "0", label: "前值保持", },
    ]
    let field = choice(
      choices,
      if s.linear {
        "1"
      } else {
        "0"
      },
      "插值方式",
      fn(v) { (io.change)(attrs().set("linear", v == "1")) },
      false,
    )
    tipped_input(
      "插值方式", "逻辑型信号、整数和总线码字始终使用前值保持。",
      field,
    )
  } else {
    @r.empty()
  }
  let note = if row {
    @r.empty()
  } else {
    let text = if edge {
      "在所选边沿加上延时后读取输出。请核对 CLK 或 EOC 对应的转换相位。"
    } else {
      "在波形交集内等距取样。插值会影响噪声与失真，未执行抗混叠滤波。"
    }
    h("p", cls("capture-explain"), [txt(text)])
  }
  @r.fragment([
    heading,
    source,
    div("capture-grid", [
      input_group("时间列", times),
      units,
      rate,
      trigger,
      delay,
      stride,
      interp,
    ]),
    note,
  ])
}

///|
fn extraction_controls(
  io : CaptureFields,
  unit : Double,
  display : (Double) -> Unit,
) -> @r.Node {
  let s = io.settings
  let suffix = unit_name(io.time_units, unit)
  let start : TimeBox = {
    label: "起始时间",
    placeholder: "最早",
    seconds: s.startSec,
    change: io.change,
    scale: unit,
    suffix,
    key_name: "startSec",
  }
  let end : TimeBox = {
    label: "结束时间",
    placeholder: "最晚",
    seconds: s.endSec,
    change: io.change,
    scale: unit,
    suffix,
    key_name: "endSec",
  }
  let time = choice(
    io.time_units,
    decimal(unit),
    "截取时间单位",
    fn(v) { display(numeric_value(v)) },
    false,
  )
  let sizes : FixedArray[OptionItem] = FixedArray::makei(17, fn(i) {
    if i == 0 {
      return { value: "0", label: "最长 2 的幂", }
    }
    if i == 1 {
      return { value: "-1", label: "全部取样点", }
    }
    let size = 1 << (i + 4)
    { value: size.to_string(), label: ticks_text(size), }
  })
  let length = optional_select("导入 FFT 点数", s.n, sizes, fn(n) {
    (io.change)(attrs().set("n", n))
  })
  let ratios : FixedArray[OptionItem] = FixedArray::makei(10, fn(i) {
    let value = (1 << i).to_string()
    { value, label: value, }
  })
  let osr = choice(
    ratios,
    decimal(s.osr),
    "导入 OSR",
    fn(v) { (io.change)(attrs().set("osr", numeric_value(v))) },
    false,
  )
  let window = choice(
    io.windows,
    s.win,
    "导入窗函数",
    fn(v) { (io.change)(attrs().set("win", v)) },
    false,
  )
  div("capture-grid scope-fields", [
    div("capture-unit", [plain("span", "绝对时间范围"), time]),
    @r.render(optional_time, start),
    @r.render(optional_time, end),
    setting(
      "跳过启动样本",
      s.skip.to_double(),
      fn(v) { (io.change)(attrs().set("skip", v.to_int())) },
      min=0,
      max=8388608,
      step="1",
      unit="点",
    ),
    input_group("FFT 点数", length),
    input_group("过采样率 OSR", osr),
    input_group("窗函数", window),
  ])
}

///|
#export_name("captureFields")
pub fn capture_fields(io : CaptureFields) -> @r.Node {
  let s = io.settings
  let custom = s.startSec.is_finite() ||
    s.endSec.is_finite() ||
    s.skip != 0 ||
    s.n != 0 ||
    s.osr > 1.0 ||
    s.scale != 0.0
  let (more, expand) = @r.use_state(custom)
  let (manual, edit) = @r.use_state(false)
  let (time_unit, display) = @r.use_state(1.0e-6)
  let choices = @r.memo(io.columns, fn() { column_choices(io.columns) })
  let help = if s.mode == "diff" {
    "diff"
  } else if s.mode == "bits" && manual {
    "bus"
  } else if s.sampling == "edge" {
    "edge"
  } else if s.mode != "volt" {
    "bus"
  } else {
    ""
  }
  let props = cls("capture-fields")
  if help != "" {
    ignore(props.set("data-manual-view", help))
  }
  let reset = icon_button(
    "重置导入选项",
    glyph("RotateCcw"),
    fn() {
      (io.reset)()
      edit(false)
      expand(false)
    },
    "",
    false,
  )
  let heading = div("capture-heading", [
    wrap("h3", [glyph("Waves"), txt("信号设置")]),
    reset,
  ])
  let toggle = cls("capture-more plain")
    .set("aria-expanded", more)
    .set("onClick", fn() { expand(!more) })
  h("section", props, [
    heading,
    import_options(io, choices, edit),
    bus_mapping(io, choices, manual, edit),
    wrap("hr", []),
    timing_fields(io, choices),
    h("button", toggle, [
      txt("截取时间与 FFT 设置"),
      glyph("ChevronDown"),
    ]),
    if more {
      extraction_controls(io, time_unit, display)
    } else {
      @r.empty()
    },
  ])
}
