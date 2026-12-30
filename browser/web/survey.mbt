///|
#export_name("classify")
pub fn classify(architecture : String, title : String) -> FixedArray[String] {
  @bench.classify(architecture, title)
}

///|
#export_name("matchesResearch")
pub fn matches(row : @bench.Row, filter : @bench.Filter) -> Bool {
  @bench.matches(row, filter)
}

///|
#export_name("proximity")
pub fn proximity(
  fs : Double,
  bw : Double,
  ref_fs : Double,
  ref_bw : Double,
) -> @bench.Proximity {
  @bench.proximity(fs, bw, ref_fs, ref_bw)
}

///|
#export_name("neighbors")
pub fn neighbors(
  rows : FixedArray[@bench.Row],
  fs : Double,
  bw : Double,
  factor : Double,
) -> FixedArray[Int32] {
  @bench.neighbors(rows, fs, bw, factor)
}

///|
#export_name("distribution")
pub fn distribution(
  values : FixedArray[Double],
  logarithmic : Bool,
) -> @bench.Distribution {
  @bench.distribution(values, logarithmic)
}

///|
/// Identity-preserving references to design records held by React.
#external
type Snapshot

///|
#export_name("changeDesign")
pub fn change_design(
  points : FixedArray[Snapshot],
  current : Int32,
  action : String,
  index : Int32,
  items : FixedArray[Snapshot],
) -> @bench.Comparison[Snapshot]? {
  guard @bench.Comparison::new(points, current) is Some(group) else {
    return None
  }
  match action {
    "select" => group.select(index)
    "edit" =>
      group.edit(index, if items.length() == 0 { None } else { Some(items[0]) })
    "add" => group.append(items, if index == -1 { None } else { Some(index) })
    _ => None
  }
}

///|
#export_name("designSelection")
pub fn design_selection(
  points : FixedArray[Snapshot],
  index : Int32,
) -> @bench.Selection[Snapshot]? {
  guard @bench.Comparison::new(points, index) is Some(group) else {
    return None
  }
  group.selection()
}

///|
#export_name("designOrder")
pub fn design_order(
  design : Snapshot,
  index : Int32,
  others : FixedArray[Snapshot],
) -> FixedArray[Snapshot]? {
  let selection : @bench.Selection[Snapshot] = { design, index, others, }
  guard selection.comparison() is Some(group) else { return None }
  Some(group.points)
}

///|
#export_name("spectrumPoint")
pub fn spectrum_point(a : Review, example : Bool) -> @bench.DesignPoint {
  @bench.spectrum_point(
    a.p.get("fs").number(),
    a.p.get("osr").number(),
    a.sndr,
    a.signalHz,
    example,
  )
}

///|
#export_name("pvtPoint")
pub fn pvt_point(
  row : @bench.Condition,
  fs : Double,
  osr : Double,
  example : Bool,
) -> @bench.DesignPoint? {
  row.design_point(fs, osr, example, @format.decimal)
}

///|
#export_name("designIssue")
pub fn point_issue(d : Field) -> String {
  let power = d.get("power")
  @bench.design_issue(
    d.get("name").string(),
    d.get("fs").number(),
    d.get("bw").number(),
    d.get("sndr").number(),
    if power.kind() == "null" {
      None
    } else {
      Some(power.number())
    },
  )
}

///|
extern "js" fn missing_metric() -> TableValue =
  #| ()=>null

///|
#export_name("designTable")
pub fn design_table(
  points : FixedArray[@bench.DesignPoint],
  reference : Int32,
) -> FixedArray[FixedArray[TableValue]] {
  flatten_cells(@report.design_rows(points, reference), blank=missing_metric())
}

///|
#export_name("benchmarkRows")
pub fn benchmark_rows(
  point : @bench.DesignPoint,
  rows : FixedArray[@report.SurveyPeer],
  factor : Double,
) -> FixedArray[FixedArray[TableValue]] {
  flatten_cells(
    @report.benchmark_rows(point, rows, factor),
    blank=missing_metric(),
  )
}

///|
#export_name("surveyTick")
pub fn survey_tick(v : Double) -> String {
  @format.scale_label(v)
}
