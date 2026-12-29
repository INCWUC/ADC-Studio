///|
fn loop_terms(values : FixedArray[Double]) -> String {
  let powers = ["", " z⁻¹", " z⁻²", " z⁻³"]
  let mut out = "1"
  for k in 1..<values.length() {
    let v = values[k]
    if v.abs() < 1.0e-12 {
      continue
    }
    out += (if v < 0.0 { " − " } else { " + " }) +
      compact(v.abs(), digits=7) +
      powers[k]
  }
  out
}

///|
fn response_csv(
  theory : @shaping.Theory,
  fs : Double,
  n : Int32,
) -> FixedArray[FixedArray[@report.Cell]] {
  let t = theory.t
  FixedArray::makei(theory.expected.length() + 1, fn(i) {
    if i == 0 {
      return [
        Text("frequency_Hz"),
        Text("NTF_power"),
        Text("expected_dBFS_bin"),
      ]
    }
    let k = i - 1
    let f = k.to_double() / n.to_double()
    [
      Numeric(fs * k.to_double() / n.to_double()),
      Numeric(@shaping.loop_power(t.numerator, t.denominator, f)),
      Numeric(theory.expected[k]),
    ]
  })
}

///|
fn response_stages(t : @shaping.Transfer, p : @shaping.LoopConfig) -> @r.Node {
  fn step(name : String, s : String) -> @r.Node {
    wrap("p", [plain("b", name), txt("　" + s)])
  }
  let ef = if t.ef_num.length() > 1 {
    step(
      "误差反馈",
      "EF = (1 − B / A) e。B = " +
      loop_terms(t.ef_num) +
      "，A = " +
      loop_terms(t.ef_den) +
      "。差分方程只读取过去的状态。",
    )
  } else {
    @r.empty()
  }
  let ci = if t.ciOrder > 0 {
    let a = compact(t.a, digits=6)
    let gain = t.ciGain
    let equation = if t.ciOrder == 1 {
      "CIFF = " + compact(gain, digits=6) + " s₁。"
    } else {
      "s₂[n+1] = " +
      a +
      " s₂[n] + s₁[n]。CIFF = " +
      compact(2.0 * gain, digits=6) +
      " s₁ + " +
      compact(gain * gain, digits=6) +
      " s₂。"
    }
    step("积分前馈", "s₁[n+1] = " + a + " s₁[n] + e[n]。" + equation)
  } else {
    @r.empty()
  }
  panel_view("一个采样周期", [
    div("card-text", [
      step(
        "1　采样与反馈", "u = x + EF，v = u + CIFF。x 含采样噪声和抖动，v 是本次逐拍比较的输入。",
      ),
      step(
        "2　判决与残差", "模拟输出 y 取保留的实际位权之和加 0.5 LSB。残差 r = v − y。存储量 e = u − y + 残差噪声。数字校正仅作用于输出。",
      ),
      ef,
      ci,
      step(
        "3　验证",
        "丢弃 " +
        ticks_text(p.warm) +
        " 点，保留 " +
        ticks_text(p.n) +
        " 点。噪声序列按来源分开，使用同一个种子可重放每一拍。",
      ),
    ]),
  ])
}

///|
#export_name("loopResponse")
pub fn loop_response(
  p : @shaping.LoopConfig,
  theory : @shaping.Theory,
  fs : Double,
) -> @r.Node {
  let t = theory.t
  let equation = div("transfer", [
    plain("b", "NTF(z) ="),
    wrap("div", [
      plain("span", loop_terms(t.numerator)),
      plain("span", loop_terms(t.denominator)),
    ]),
  ])
  let magnitude = graph(
    [line_data("|NTF|", t.magnitude())],
    "f / fs（对数）",
    "幅度 (dB)",
    x0=-5,
    x1=@math.log10(0.5),
    log=true,
  )
  let summary = div("ns-readout", [
    readout("最大 |NTF| ", compact(theory.peak, digits=4)),
    readout("最大极点模 ", compact(t.poles, digits=4)),
    readout("带内噪声 ", @format.precision(theory.noise, 4) + " LSB"),
    readout("理论 SQNR ", quantity(theory.sqnr) + " dB"),
  ])
  let details = "输入 " +
    decimal(p.level) +
    " dBFS，积分至 " +
    frequency(fs / 2.0 / p.osr.to_double()) +
    "。只按独立白量化误差估算，未计入电容失配、噪声、限幅或闲置音。极点位置不能单独判断非线性稳定性。"
  let download = csv_action("响应 CSV", "NS_transfer.csv", fn() {
    response_csv(theory, fs, p.n)
  })
  let response = panel_view(
    "线性化 NTF",
    [equation, magnitude, summary, note(details)],
    mark="Orbit",
    action=download,
  )
  @r.fragment([response, response_stages(t, p)])
}
