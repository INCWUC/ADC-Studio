///|
fn bit_word(value : Int32, width : Int32) -> String {
  let out = StringBuilder()
  for i in 0..<width {
    out.write_char(
      if (value & (1 << (width - i - 1))) != 0 {
        '1'
      } else {
        '0'
      },
    )
  }
  out.to_string()
}

///|
fn register_view(
  bits : Int32,
  code : Int32,
  current : Int32,
  select : (Int32) -> Unit,
) -> @r.Node {
  let buttons = FixedArray::makei(bits, fn(i) {
    let state = if i + 1 == current {
      "selected"
    } else if i >= current {
      "unknown"
    } else {
      ""
    }
    let v = if i >= current {
      "·"
    } else {
      ((code >> (bits - i - 1)) & 1).to_string()
    }
    let p = cls(state).set("key", i).set("onClick", fn() { select(i + 1) })
    h("button", p, [plain("small", "B" + (bits - i - 1).to_string()), txt(v)])
  })
  div("register", buttons)
}

///|
fn decisions(
  steps : FixedArray[@design.BinaryStep],
  current : Int32,
  reference : Double,
) -> @r.Node {
  let bits = steps.length()
  let rows = FixedArray::makei(current, fn(i) {
    let item = steps[i]
    let style = cls(if i == current - 1 { "selected-row" } else { "" }).set(
      "key", i,
    )
    h("tr", style, [
      cell_text("B" + (bits - 1 - i).to_string()),
      cell_text(bit_word(item.trial, bits)),
      cell_text(@format.metric(item.error * reference, 6)),
      cell_text(bit_word(item.code, bits)),
    ])
  })
  let labels : FixedArray[@r.Node] = [
    plain("th", "位"),
    plain("th", "试探码"),
    plain("th", "VIN − VDAC (V)"),
    plain("th", "结果码"),
  ]
  panel_view("逐位判决记录", [
    div("scroll-table tabular numeric", [table_body(labels, rows)]),
  ])
}

///|
fn top_plate(
  bits : Int32,
  v : Double,
  reference : Double,
  cu : Double,
  strategy : String,
  choose : (String) -> Unit,
) -> @r.Node {
  let mcs = @design.ideal_switch(bits, v, reference, cu, true)
  let mono = @design.ideal_switch(bits, v, reference, cu, false)
  let run = if strategy == "mcs" { mcs } else { mono }
  let methods = segmented(
    [
      { key: "mcs", label: txt("VCM / MCS"), selected: strategy == "mcs", },
      { key: "mono", label: txt("单调下降"), selected: strategy == "mono", },
    ],
    fn(i) { choose(if i == 0 { "mcs" } else { "mono" }) },
    true,
  )
  let plot = graph(
    [
      line_data("正端顶板", FixedArray::makei(bits, fn(i) { run[i].vp })),
      line_data("负端顶板", FixedArray::makei(bits, fn(i) { run[i].vn })),
      line_data(
        "共模",
        FixedArray::makei(bits, fn(i) { (run[i].vp + run[i].vn) / 2.0 }),
      ),
    ],
    "比较序号",
    "电压 (V)",
    points=true,
    x0=1,
    x1=bits.to_double(),
  )
  let caption = "使用等效差分输入 Vp = VIN，Vn = Vref − VIN。每侧总电容为 2^(N−1) Cu，首拍直接比较。MCS 底板初始置于 Vref / 2，单调方案初始置于 Vref。按理想电源 ΣVΔQ 计算本次转换的净供能，含共模回馈，不计采样、复位及驱动开销。"
  panel_view(
    "差分顶板切换",
    [
      plot,
      div("inline-actions cdac-metrics", [
        wrap("span", [
          txt("MCS 净供能 "),
          plain("b", @format.short(mcs[bits - 1].work, 3) + " fJ"),
        ]),
        wrap("span", [
          txt("单调下降净供能 "),
          plain("b", @format.short(mono[bits - 1].work, 3) + " fJ"),
        ]),
      ]),
      h("p", cls("small-note"), [txt(caption)]),
    ],
    action=methods,
  )
}

///|
#export_name("successivePage")
pub fn successive_page() -> @r.Node {
  let (bits, set_bits) = tool("sar-bit", 8)
  let (v, value) = tool("sar-v", 0.673)
  let (reference, set_ref) = tool("sar-ref", 1.0)
  let (strategy, choose) = tool("sar-method", "mcs")
  let (cu, set_cu) = tool("sar-cu", 2.0)
  let (current, select) = @r.use_state(1)
  let (auto, play) = @r.use_state(false)
  let list = @design.binary_steps(bits, v)
  let item = list[current - 1]
  let tick = if auto {
    current.to_string() + "/" + bits.to_string()
  } else {
    ""
  }
  @r.effect(tick, fn() {
    if auto && current < bits {
      return @r.after(800, fn() { select(current + 1) })
    }
    if auto {
      play(false)
    }
    fn() { () }
  })
  fn manual(n : Int32) -> Unit {
    play(false)
    select(n)
  }
  let summary = stats([
    reading("输入电平", @format.short(v * reference, 5), unit="V"),
    reading("试探电平", @format.short(item.dac * reference, 5), unit="V"),
    reading(
      "比较器判决",
      if item.keep {
        "1 · 保留"
      } else {
        "0 · 清零"
      },
    ),
    reading("当前码字", item.code.to_string()),
  ])
  let previous = h(
    "button",
    cls("button sm")
    .set("disabled", current == 1)
    .set("onClick", fn() { manual(current - 1) }),
    [glyph("ArrowLeft"), txt("上一步")],
  )
  let next = h(
    "button",
    cls("button sm")
    .set("disabled", current == bits)
    .set("onClick", fn() { manual(current + 1) }),
    [txt("下一步"), glyph("ArrowRight")],
  )
  let label = if auto {
    "暂停"
  } else if current == bits {
    "重新演示"
  } else {
    "自动演示"
  }
  let toggle_play = toolbar_action(
    "button primary sm",
    if auto {
      "Pause"
    } else {
      "Play"
    },
    label,
    fn() {
      if current == bits {
        select(1)
      }
      play(!auto)
    },
  )
  let levels = FixedArray::makei(bits, fn(i) {
    list[Int32::min(i, current - 1)].dac * reference
  })
  let trial = graph(
    [
      line_data(
        "输入",
        FixedArray::make(bits, v * reference),
        color=series_color(1),
      ),
      line_data(
        "试探电平（保持当前值）",
        levels,
        color=series_color(0),
      ),
    ],
    "比较序号",
    "电压 (V)",
    x0=1,
    x1=bits.to_double(),
    min=0,
    max=reference,
    step=true,
    points=true,
  )
  let title = "第 " +
    current.to_string() +
    " / " +
    bits.to_string() +
    " 次比较"
  let demonstration = panel_view(
    title,
    [
      register_view(bits, item.code, current, manual),
      div("inline-actions", [previous, toggle_play, next]),
      h("div", attrs().set("style", attrs().set("marginTop", 24)), [trial]),
    ],
    mark="Binary",
  )
  let settings = panel_view(
    "逐次逼近",
    [
      range_field("分辨率", 3, 12, 1, bits.to_double(), "bit", fn(n) {
        manual(1)
        set_bits(n.to_int())
      }),
      range_field("输入 / Vref", 0, 1, 0.001, v, "", fn(x) {
        manual(1)
        value(x)
      }),
      setting("参考电压", reference, set_ref, unit="V", min=0.01, max=50),
      setting("切换阵列 Cu", cu, set_cu, unit="fF", min=0.001, max=100000),
      div("hint", [
        glyph("Info"),
        txt(
          "理想单端 SAR，先试探最高位。VIN ≥ VDAC 时保留该位，否则清零。点击位寄存器可直接查看一次比较。",
        ),
      ]),
    ],
    reset=fn() {
      set_bits(8)
      value(0.673)
      set_ref(1.0)
      manual(1)
      choose("mcs")
      set_cu(2.0)
    },
  )
  div("tool-layout", [
    div("tool-main", [
      summary,
      demonstration,
      top_plate(bits, v, reference, cu, strategy, choose),
      decisions(list, current, reference),
    ]),
    div("tool-controls", [settings]),
  ])
}
