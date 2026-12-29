///|
priv struct LoopOptions {
  p : @shaping.LoopConfig
  a : @sar.Network
  change : (@shaping.LoopConfig) -> Unit
  sweep : Bool
}

///|
fn loop_noise(o : LoopOptions) -> @r.Node {
  let p = o.p
  let apply = o.change
  let clear = toolbar_action("plain", "", "关闭随机噪声", fn() {
    apply(p.quiet())
  })
  let thermal = if p.thermal {
    let noise = compact(@shaping.thermal_noise(p, o.a), digits=6)
    @r.fragment([
      setting(
        "等效采样电容",
        p.cs,
        fn(cs) { apply({ ..p, cs, }) },
        min=0.01,
        max=1.0e9,
        unit="fF",
      ),
      setting(
        "温度",
        p.temperature,
        fn(temperature) { apply({ ..p, temperature, }) },
        min=-273.15,
        max=1000,
        unit="°C",
      ),
      note(
        "按单端等效电容和 " +
        decimal(o.a.c.vref) +
        " V 满量程计入 " +
        noise +
        " LSB rms。若采样噪声已含热噪声，请关闭此项。",
      ),
    ])
  } else {
    @r.empty()
  }
  panel_view(
    "非理想项",
    [
      setting(
        "逐拍比较噪声",
        p.noise,
        fn(noise) { apply({ ..p, noise, }) },
        min=0,
        max=20,
        unit="LSB",
      ),
      setting(
        "采样噪声",
        p.sampleNoise,
        fn(sampleNoise) { apply({ ..p, sampleNoise, }) },
        min=0,
        max=20,
        unit="LSB",
      ),
      if p.architecture == "SAR" {
        @r.empty()
      } else {
        setting(
          "残差存储噪声",
          p.resNoise,
          fn(resNoise) { apply({ ..p, resNoise, }) },
          min=0,
          max=20,
          unit="LSB",
        )
      },
      setting(
        "时钟抖动",
        p.jitter,
        fn(jitter) { apply({ ..p, jitter, }) },
        min=0,
        max=1.0e6,
        unit="ps",
      ),
      toggle("叠加 kT/C 噪声", p.thermal, fn(thermal) {
        apply({ ..p, thermal, })
      }),
      thermal,
      setting(
        "噪声种子",
        p.seed.to_double(),
        fn(v) { apply({ ..p, seed: v.to_int(), }) },
        min=1,
        max=1.0e8,
        step="1",
      ),
      note(
        "各项填 RMS 值。每拍独立抽取比较噪声，采样与存储噪声每周期各取一次。阵列失配由共享 SAR 设计控制。",
      ),
    ],
    mark="Dices",
    extra="lab-controls",
    action=clear,
  )
}

///|
fn jump_link(hash : String, label : String) -> @r.Node {
  h("a", cls("plain").set("href", "#" + hash), [
    txt(label + " "),
    glyph("ArrowRight"),
  ])
}

///|
fn loop_extra(label : String, items : FixedArray[@r.Node]) -> @r.Node {
  h("details", cls("ns-extra"), [
    wrap("summary", [txt(label), glyph("ChevronDown")]),
    div("lab-controls", items),
  ])
}

///|
fn loop_quantizer(o : LoopOptions) -> @r.Node {
  let p = o.p
  let apply = o.change
  if !p.shared {
    return div("ns-two", [
      setting(
        "SAR 位数",
        p.bits.to_double(),
        fn(x) { apply({ ..p, bits: x.to_int(), }) },
        min=4,
        max=14,
        unit="bit",
        step="1",
      ),
      setting(
        "采样频率",
        p.fs / 1.0e6,
        fn(x) { apply({ ..p, fs: x * 1.0e6, }) },
        min=0.001,
        max=100000,
        unit="MHz",
      ),
    ])
  }
  let c = o.a.c
  let chip = div("ns-chip", [
    plain(
      "b",
      c.bits.to_string() +
      " bit · " +
      o.a.n.to_string() +
      " 拍 · " +
      decimal(c.fs) +
      " MS/s",
    ),
    wrap("p", [
      txt(
        c.sections.to_string() +
        " 段阵列 · σ " +
        decimal(c.sigma) +
        "% · 失调 " +
        decimal(c.offset) +
        " LSB",
      ),
      wrap("br", []),
      txt("建立 " + decimal(c.time) + " ns · τ " + decimal(c.tau) + " ns"),
    ]),
    jump_link("cdac", "编辑阵列"),
  ])
  let select = selector(
    "数字重构",
    [
      ("nominal", "标称位权"),
      ("physical", "实际位权 · 诊断"),
      ("calibrated", "手动校准系数"),
    ],
    p.output,
    fn(output) { apply({ ..p, output, }) },
  )
  let keys = @shaping.omission_names()
  let masks = FixedArray::makei(keys.length(), fn(i) {
    let k = keys[i]
    let disabled = p.omit.iter().any(fn(item) { item == k })
    toggle("关闭" + @shaping.omission_label(k), disabled, fn(v) {
      apply(p.mask_error(k, v))
    })
  })
  let title = "屏蔽阵列误差" +
    (if p.omit.length() > 0 {
      " · " + p.omit.length().to_string() + " 项"
    } else {
      ""
    })
  @r.fragment([
    chip,
    tipped_input(
      "数字重构", "按目标范围限幅。实际位权用于分离模拟环路与数字输出误差。",
      select,
    ),
    if p.output == "calibrated" {
      jump_link("calibration", "核对校准系数")
    } else {
      @r.empty()
    },
    toggle("输出舍入为整数码", p.quantized, fn(quantized) {
      apply({ ..p, quantized, })
    }),
    loop_extra(title, [
      @r.fragment(masks),
      note(
        "仅在本次闭环模型内生效，保留原阵列和手动系数。切换量化器后重置。",
      ),
    ]),
  ])
}

///|
fn loop_tone(o : LoopOptions) -> @r.Node {
  let p = o.p
  let apply = o.change
  let max_bin = (p.n / (2 * p.osr) - 1).to_double()
  let df = o.a.c.fs * 1.0e6 / p.n.to_double()
  let bin = @shaping.loop_bin(p)
  let target = div("ns-target", [
    readout("输入频率 ", frequency(bin.to_double() * df, digits=5)),
    readout(
      "分析带宽 ",
      frequency(o.a.c.fs * 1.0e6 / (2 * p.osr).to_double(), digits=5),
    ),
  ])
  fn nearest(x : Double) -> Int32 {
    @shaping.nearest_bin(x, p.n, p.osr)
  }
  let inputs = if p.bin > 0 {
    let number = number_input(
      "输入频点",
      p.bin.to_double(),
      fn(x) { apply({ ..p, bin: nearest(x), }) },
      min=1,
      max=max_bin,
      step="1",
      unit="Bin",
      normalize=fn(x) { nearest(x).to_double() },
    )
    let freq = number_input(
      "目标输入频率",
      p.bin.to_double() * df,
      fn(x) { apply({ ..p, bin: nearest(x / df), }) },
      min=df,
      max=df * max_bin,
      unit="Hz",
      normalize=fn(x) { nearest(x / df).to_double() * df },
    )
    @r.fragment([
      tipped_input(
        "输入频点", "取最接近的带内奇数点，与记录长度互质。",
        number,
      ),
      input_group("目标输入频率", freq),
    ])
  } else {
    @r.empty()
  }
  let window = selector(
    "频谱窗",
    [
      ("Hann", "Hann"),
      ("Blackman-Harris", "Blackman-Harris · 4 项"),
      ("BH7", "Blackman-Harris · 7 项"),
      ("Hamming", "Hamming"),
      ("Rectangular", "Rectangular"),
    ],
    p.win,
    fn(win) { apply({ ..p, win, }) },
  )
  let advanced = loop_extra("激励与频谱设置", [
    toggle("自动选择相干频点", p.bin == 0, fn(auto) {
      apply({ ..p, bin: if auto { 0 } else { bin }, })
    }),
    inputs,
    setting(
      "启动丢弃",
      p.warm.to_double(),
      fn(v) { apply({ ..p, warm: v.to_int(), }) },
      min=0,
      max=65536,
      step="1",
      unit="点",
    ),
    input_group("频谱窗", window),
    note(
      "取最接近的带内奇数频点。相干单音的整形噪声仍可能有边界泄漏，可换 Hann 窗并增加记录长度复查。",
    ),
  ])
  @r.fragment([target, advanced])
}

///|
fn loop_feedback(o : LoopOptions) -> @r.Node {
  let p = o.p
  let apply = o.change
  if p.architecture == "SAR" {
    return @r.empty()
  }
  let hybrid = p.architecture == "Hybrid"
  let gains = if p.architecture == "Custom" {
    div("ns-chip", [
      plain(
        "b",
        "自定义 " + p.design.zeros.length().to_string() + " 阶 NTF",
      ),
      plain("p", "使用最近发送的系数副本。"),
      jump_link("ntf", "设计零极点"),
    ])
  } else {
    @r.fragment([
      if o.sweep {
        @r.empty()
      } else {
        setting(
          if hybrid {
            "EF 增益 G"
          } else {
            "反馈增益 G"
          },
          p.gain,
          fn(gain) { apply({ ..p, gain, }) },
          min=0,
          max=2,
        )
      },
      if hybrid {
        setting(
          "CIFF 增益",
          p.ciGain,
          fn(ciGain) { apply({ ..p, ciGain, }) },
          min=0,
          max=2,
        )
      } else {
        @r.empty()
      },
      if o.sweep {
        @r.empty()
      } else {
        setting(
          "泄漏",
          numeric_value(compact(p.leak * 100.0, digits=9)),
          fn(v) { apply({ ..p, leak: v / 100.0, }) },
          min=0,
          max=100,
          unit="%",
        )
      },
      if p.architecture == "Passive" {
        setting(
          "共享系数 α",
          p.alpha,
          fn(alpha) { apply({ ..p, alpha, }) },
          min=0,
          max=1,
        )
      } else {
        @r.empty()
      },
    ])
  }
  panel_view(
    "反馈通路",
    [
      gains,
      setting(
        "状态限幅",
        p.limit,
        fn(limit) { apply({ ..p, limit, }) },
        min=0,
        max=1.0e5,
        unit="±LSB",
      ),
      note(
        "0 表示关闭限幅。其余值分别限制 EF 回授量、各积分状态和 CIFF 前馈量。",
      ),
    ],
    mark="Waypoints",
    extra="lab-controls",
  )
}

///|
#export_name("loopControls")
pub fn loop_controls(
  p : @shaping.LoopConfig,
  a : @sar.Network,
  change : (@shaping.LoopConfig) -> Unit,
  noise : Bool,
  sweep : Bool,
) -> @r.Node {
  let o : LoopOptions = { p, a, change, sweep, }
  let architectures : Array[OptionItem] = []
  for value in @shaping.architecture_names() {
    if sweep && (value == "SAR" || value == "Custom") {
      continue
    }
    architectures.push({ value, label: @shaping.architecture_label(value), })
  }
  let kind = choice(
    FixedArray::from_array(architectures[:]),
    p.architecture,
    "架构",
    fn(architecture) { change({ ..p, architecture, }) },
    false,
  )
  let quantizer = segments(
    [("binary", "理想二进制"), ("shared", "共享 SAR")],
    if p.shared {
      "shared"
    } else {
      "binary"
    },
    fn(key) {
      let shared = key == "shared"
      if shared != p.shared {
        change(p.use_shared(shared))
      }
    },
    small=true,
  )
  let sizes = FixedArray::makei(5, fn(i) {
    let n = 4096 << i
    OptionItem::{ value: n.to_string(), label: ticks_text(n), }
  })
  let size = choice(
    sizes,
    p.n.to_string(),
    "分析点数",
    fn(key) { change(p.rescale(numeric_value(key).to_int(), p.osr)) },
    false,
  )
  let setup = panel_view(
    "闭环配置",
    [
      input_group("架构", kind),
      input_group("逐拍量化器", quantizer),
      loop_quantizer(o),
      div("ns-two", [
        rate_selector(p.osr, fn(osr) { change(p.rescale(p.n, osr)) }),
        input_group("分析点数", size),
      ]),
      setting(
        "输入幅度",
        p.level,
        fn(level) { change({ ..p, level, }) },
        min=-100,
        max=3,
        unit="dBFS",
      ),
      loop_tone(o),
    ],
    mark="SlidersHorizontal",
    extra="lab-controls",
    reset=fn() { change(@shaping.defaults()) },
  )
  let nonideal = loop_noise(o)
  let feedback = loop_feedback(o)
  h(
    "div",
    cls("tool-controls ns-options").set("id", "loop-options"),
    if noise {
      [setup, nonideal, feedback]
    } else {
      [setup, feedback, nonideal]
    },
  )
}
