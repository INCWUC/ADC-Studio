///|
/// Format at most one row at a time. Selected intervals may span the
/// entire record and multiple independent, nonuniform raw time axes.
fn cursor_csv(
  io : ScopePage,
  signals : FixedArray[ScopeSignal],
  range : @wave.CursorRange,
) -> Unit {
  let head : FixedArray[@report.Cell] = FixedArray::makei(
    signals.length() + 2,
    fn(i) {
      if i == 0 {
        return Text("index")
      }
      if i == 1 {
        return Text("time_s")
      }
      let l = signals[i - 2]
      Text(l.name + " (" + l.unit + ")")
    },
  )
  let first = @report.csv([head], fn(cell) { cell }, decimal)
  let rows = @report.numeric_csv(first, range.end - range.start, fn(k) {
    let i = k + range.start
    let t = io.output.lane.time(i)
    let line = StringBuilder()
    line.write_string(@report.csv_field(Numeric(i.to_double()), decimal))
    line.write_char(',')
    line.write_string(@report.csv_field(Numeric(t), decimal))
    for channel in signals {
      let value = channel.lane.value(t)
      line.write_char(',')
      line.write_string(@report.csv_field(Numeric(value), decimal))
    }
    line.to_string()
  })
  @r.save_parts(io.name + "_cursors.csv", rows, "text/csv;charset=utf-8")
}

///|
fn measure_cursors(
  io : ScopePage,
  signals : FixedArray[ScopeSignal],
  raw : FixedArray[@wave.Lane],
  ab : @wave.Interval,
  base : Int32,
  near : Int32,
) -> @r.Node {
  let head = ["信号", "A", "B", "B − A", "单位"]
  let columns = FixedArray::makei(head.length(), fn(k) { plain("th", head[k]) })
  fn data(k : Int32, s : String) -> @r.Node {
    h("td", attrs().set("data-label", head[k]), [txt(s)])
  }
  let rows = FixedArray::makei(signals.length(), fn(i) {
    let l = signals[i]
    let v = l.lane.value(ab.a)
    let u = l.lane.value(ab.b)
    h("tr", attrs().set("key", l.id), [
      cell_text(l.name),
      data(1, bus_reading(v, l.bus, base, io.bits)),
      data(2, bus_reading(u, l.bus, base, io.bits)),
      data(3, compact(u - v, digits=6)),
      cell_text(l.unit),
    ])
  })
  let output = io.output.lane
  let gap = @r.memo_all([@r.dep(raw), @r.dep(output), @r.dep(near)], fn() {
    @wave.margins(raw, output.time(near))
  })
  let info = if raw.iter().any(fn(l) { l.digital }) {
    note(
      "距 A 最近的采样点 #" +
      near.to_string() +
      " · 前次翻转至采样 " +
      scope_time(gap[0]) +
      "，采样至下次翻转 " +
      scope_time(gap[1]) +
      "。仅统计导出数据可见的输入码变化或位线过阈值事件。",
    )
  } else {
    @r.empty()
  }
  panel_view("双游标测量", [
    div("scroll-table scope-measure", [table_body(columns, rows)]),
    info,
  ])
}

///|
fn scope_send(
  io : ScopePage,
  signals : FixedArray[ScopeSignal],
  range : @wave.CursorRange,
  select : (@wave.Interval) -> Unit,
) -> @r.Node {
  let output = io.output.lane
  let n = range.end - range.start
  let issue = if n < 64 {
    "请选中至少 64 个采样点，当前选中 " +
    n.to_string() +
    " 个。"
  } else {
    (io.valid)(range.start, n)
  }
  let all = toolbar_action("button sm", "", "选中全部", fn() {
    select({ a: output.time(0), b: output.time(output.v.length() - 1), })
  })
  let csv = cls("button sm")
    .set("disabled", n < 1)
    .set("onClick", fn() { cursor_csv(io, signals, range) })
  let stat = cls("button sm")
    .set("disabled", n < 1)
    .set("onClick", fn() { (io.apply)(range.start, range.end, "linearity") })
  let fft = cls("button primary sm")
    .set("disabled", issue != "")
    .set("title", issue)
    .set("onClick", fn() { (io.apply)(range.start, range.end, "fft") })
  let actions = div("lab-actions", [
    all,
    h("button", csv, [glyph("Download"), txt("区间 CSV")]),
    h("button", stat, [txt("分析 DNL / INL")]),
    h("button", fft, [txt("区间 FFT "), glyph("ArrowRight")]),
  ])
  let info = note(
    "滚轮缩放，Shift 拖动平移。框选同时更新 A/B 区间。绿色虚线为取样时刻，超过 80 点时隐藏。",
  )
  @r.fragment([
    div("inline-actions", [info, actions]),
    if issue != "" {
      div("hint", [txt("区间 FFT · " + issue)])
    } else {
      @r.empty()
    },
  ])
}
