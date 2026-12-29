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
#export_name("designIssue")
pub fn design_issue(
  name : String,
  fs : Double,
  bw : Double,
  sndr : Double,
  power : Double,
  known : Bool,
) -> String {
  @bench.design_issue(
    name,
    fs,
    bw,
    sndr,
    if known {
      Some(power)
    } else {
      None
    },
  )
}
