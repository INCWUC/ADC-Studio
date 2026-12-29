///|
pub(all) struct RunPlan {
  n : Int32
  osr : Double
  frames : Int32
  start : Int32
  win : String
}

///|
pub fn batch_table(
  rows : FixedArray[@bench.Condition],
  limits : @bench.Limits,
  plan : RunPlan?,
) -> FixedArray[FixedArray[Cell]] {
  let names = [
    "文件", "工艺角", "VDD (V)", "温度 (°C)", "MC", "判定", "SNDR (dB)",
    "SFDR (dBc)", "ENOB (bit)", "SNR (dB)", "THD (dBc)", "输入频率 (Hz)", "基波 (dBFS)",
    "采样率 (Hz)", "FFT 点数", "窗函数", "OSR", "段数", "起点", "信号",
    "取样方式", "诊断 / 失败原因", "SNDR 下限", "SFDR 下限", "ENOB 下限",
    "最低指标",
  ]
  let keys = ["sndr", "sfdr", "enob"]
  let minima = keys.map(fn(key) {
    let values = FixedArray::makei(rows.length(), fn(i) { rows[i].metric(key) })
    @bench.statistics(values).min
  })
  fn value(x : Double) -> Cell {
    if x.is_finite() {
      Numeric(x)
    } else {
      Empty
    }
  }
  FixedArray::makei(rows.length() + 1, fn(i) {
    if i == 0 {
      return FixedArray::makei(names.length(), fn(j) { Text(names[j]) })
    }
    let r = rows[i - 1]
    let lowest : Array[String] = []
    for j in 0..<keys.length() {
      if r.metric(keys[j]) == minima[j] {
        lowest.push(keys[j].to_upper())
      }
    }
    let line : FixedArray[Cell] = FixedArray::make(names.length(), Empty)
    line[0] = Text(r.name)
    line[1] = Text(r.process)
    line[2] = value(r.vdd)
    line[3] = value(r.temp)
    if r.run != "" {
      line[4] = Text(r.run)
    }
    line[5] = Text(r.grade(limits))
    if r.result is Some(v) {
      line[6] = value(v.sndr)
      line[7] = value(v.sfdr)
      line[8] = value(v.enob)
      line[9] = value(v.snr)
      line[10] = value(v.thd)
      line[11] = value(v.fin)
      line[12] = value(v.level)
      line[13] = value(v.fs)
      line[19] = Text(v.signal)
      line[20] = Text(v.acquisition)
      line[21] = Text(v.notes)
    }
    line[17] = Numeric(1.0)
    if plan is Some(p) {
      line[14] = Numeric(p.n.to_double())
      line[15] = Text(p.win)
      line[16] = Numeric(p.osr)
      line[17] = Numeric(p.frames.to_double())
      line[18] = Numeric(p.start.to_double())
    }
    if r.problem != "" {
      line[21] = Text(r.problem)
    }
    line[22] = Numeric(limits.sndr)
    line[23] = Numeric(limits.sfdr)
    line[24] = Numeric(limits.enob)
    line[25] = Text(lowest.iter().join(" / "))
    line
  })
}
