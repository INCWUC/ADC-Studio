///|
/// The worker streams measured trials in the same order as scan_points.
/// A calculation error can have a partial measurement or no result at all.
pub(all) struct ScanEntry {
  trial : @shaping.TrialResult?
  error : String
}

///|
pub(all) struct ScanDriver {
  p : @shaping.LoopConfig
  sar : @sar.Config
  run : (@shaping.LoopConfig, String, (ScanEntry) -> Unit, (String) -> Unit) -> () -> Unit
  apply : (@shaping.LoopConfig) -> Unit
}

///|
priv struct ScanDisplay {
  mode : String
  cases : FixedArray[@shaping.ScanPoint]
  rows : FixedArray[ScanEntry]
  stats : @shaping.ScanStatistics
  busy : Bool
  error : String
  start : () -> Unit
  stop : () -> Unit
}

///|
/// Retain completed rows on stop. A parameter change invalidates the
/// previous results immediately, including during the grid's debounce.
fn use_scan(io : ScanDriver, mode : String) -> ScanDisplay {
  let cases = @r.memo_all([@r.dep(io.p), @r.dep(io.sar), @r.dep(mode)], fn() {
    @shaping.scan_points(io.p, mode, decimal)
  })
  let blank : Cohort[FixedArray[@shaping.ScanPoint], ScanEntry] = {
    design: cases,
    rows: [],
  }
  let (state, save) = @r.use_state(blank)
  let (busy, wait_for) = @r.use_state(false)
  let (error, warn) = @r.use_state("")
  let pending = @r.use_ref(fn() { () })
  fn stop() -> Unit {
    (pending.current)()
    wait_for(false)
  }
  fn start() -> Unit {
    (pending.current)()
    save(blank)
    warn("")
    wait_for(true)
    let rows : Array[ScanEntry] = []
    pending.current = (io.run)(
      io.p,
      mode,
      fn(row) {
        if rows.length() >= cases.length() {
          return
        }
        rows.push(row)
        save({ design: cases, rows: FixedArray::from_array(rows[:]), })
      },
      fn(problem) {
        warn(problem)
        wait_for(false)
      },
    )
  }
  @r.effect_on([@r.dep(cases)], fn() {
    save(blank)
    wait_for(false)
    warn("")
    if mode == "grid" {
      pending.current = @r.after(90, start)
    }
    fn() { (pending.current)() }
  })
  let valid = @r.same(state.design, cases)
  let rows = if valid { state.rows } else { [] }
  let stats = @shaping.scan_statistics(
    FixedArray::makei(rows.length(), fn(i) { rows[i].trial }),
  )
  {
    mode,
    cases,
    rows,
    stats,
    busy: valid && busy,
    error: if valid {
      error
    } else {
      ""
    },
    start,
    stop,
  }
}

///|
fn ScanDisplay::progress(self : ScanDisplay) -> @r.Node {
  if self.busy {
    h(
      "progress",
      attrs().set("max", self.cases.length()).set("value", self.rows.length()),
      [],
    )
  } else if self.error != "" {
    let tag = if self.mode == "grid" { "div" } else { "p" }
    h(tag, cls("error-text").set("role", "alert"), [txt(self.error)])
  } else {
    @r.empty()
  }
}

///|
fn ScanEntry::score(self : ScanEntry) -> Double {
  match self.trial {
    Some(v) => v.sndr
    None => @double.not_a_number
  }
}

///|
fn ScanDisplay::delta(self : ScanDisplay, i : Int32) -> Double {
  let r = self.rows
  if i >= r.length() || r[0].error != "" || r[i].error != "" {
    return @double.not_a_number
  }
  r[i].score() - r[0].score()
}

///|
fn scan_numeric(v : Double) -> @report.Cell {
  if v.is_finite() {
    Numeric(v)
  } else {
    Text("")
  }
}

///|
fn scan_export(
  s : ScanDisplay,
  name : String,
  headers : FixedArray[String],
  data : (Int32, ScanEntry) -> FixedArray[@report.Cell],
) -> @r.Node {
  let grid = s.mode == "grid"
  let title = if grid {
    "导出 " + s.rows.length().to_string() + " 点"
  } else {
    "扫描 CSV"
  }
  fn download() -> Unit {
    let rows = FixedArray::makei(s.rows.length() + 1, fn(i) {
      if i == 0 {
        FixedArray::makei(headers.length(), fn(j) {
          @report.Cell::Text(headers[j])
        })
      } else {
        data(i - 1, s.rows[i - 1])
      }
    })
    csv_file(name, rows)
  }
  h(
    "button",
    cls("plain").set("disabled", s.rows.length() == 0).set("onClick", download),
    [glyph("Download"), txt(title)],
  )
}
