///|
pub(all) struct ResearchRanges {
  fs : @bench.Bounds
  bw : @bench.Bounds
}

///|
/// Project v0.6 stores an optional JSON boolean on a range. Avoid leaking
/// the compiled representation of Option[Bool] into the file format.
extern "js" fn custom_range(b : @bench.Bounds) -> Bool =
  #| b=>b.custom===true

///|
extern "js" fn save_range(b : @bench.Bounds, custom : Bool) -> @bench.Bounds =
  #| ({min,max,unit},custom)=>custom?{min,max,unit,custom:true}:{min,max,unit}

///|
fn band_default() -> @bench.Bounds {
  { min: "", max: "", unit: 2, }
}

///|
priv struct TopicFilter {
  families : FixedArray[Family]
  active : FixedArray[String]
  select : (FixedArray[String]) -> Unit
  all : Bool
  match_all : (Bool) -> Unit
}

///|
fn family_switches(o : TopicFilter) -> @r.Node {
  family_filters(o.families, o.active, o.select, o.all, o.match_all)
}

///|
fn research_ranges(
  r : ResearchRanges,
  apply : (ResearchRanges) -> Unit,
) -> @r.Node {
  fn field(d : String, value : @bench.Bounds) -> @r.Node {
    range_filter(d, value, custom_range(value), fn(v, custom) {
      let band = save_range(v, custom)
      apply(if d == "fs" { { ..r, fs: band, } } else { { ..r, bw: band, } })
    })
  }
  div("survey-ranges", [field("fs", r.fs), field("bw", r.bw)])
}

///|
priv struct Matched {
  list : FixedArray[Paper]
  peers : FixedArray[Paper]
}

///|
fn survey_search(
  records : FixedArray[Paper],
  types : FixedArray[String],
  all : Bool,
  venue : String,
  since : Int32,
  ranges : ResearchRanges,
  order : String,
  design : @bench.DesignPoint?,
  factor : Double,
  near : Bool,
) -> Matched {
  let fs = @bench.interval(ranges.fs, round_unit)
  let bw = @bench.interval(ranges.bw, round_unit)
  if fs.error != "" || bw.error != "" {
    return { list: [], peers: [], }
  }
  let filter : @bench.Filter = {
    types,
    all,
    venue,
    since,
    fsLow: fs.low,
    fsHigh: fs.high,
    bwLow: bw.low,
    bwHigh: bw.high,
  }
  let rows : FixedArray[@bench.Row] = FixedArray::makei(records.length(), fn(
    i,
  ) {
    let r = records[i]
    {
      fs: r.fs,
      bw: r.bw,
      index: r.index,
      tags: r.tags,
      year: r.year,
      venue: r.venue,
    }
  })
  fn metric(i : Int32, axis : String) -> Double {
    let p = records[i]
    match axis {
      "power" => p.power.value()
      "schreier" => p.schreier.value()
      _ => p.sndr.value()
    }
  }
  let selected = @bench.research_order(
    rows, filter, order, metric, design, factor, near,
  )
  fn lookup(ids : FixedArray[Int32]) -> FixedArray[Paper] {
    FixedArray::makei(ids.length(), fn(i) { records[ids[i]] })
  }
  { list: lookup(selected.positions), peers: lookup(selected.peers), }
}

///|
pub(all) struct ReferenceInfo {
  design : @bench.DesignPoint?
  factor : Double
  nearby : Bool
  group : Bool
  index : Int32
  count : Int32
}

///|
pub(all) struct ResearchMap {
  bench : @r.Opaque
  list : FixedArray[Paper]
  peers : FixedArray[Paper]
  active : FixedArray[String]
  ranges : ResearchRanges
  show : (Paper) -> Unit
  update : (@r.Opaque) -> Unit
  edit : () -> Unit
  add : () -> Unit
}

///|
pub(all) struct ResearchIO {
  id : String
  points : FixedArray[@literature.PointReference]
  catalog : @literature.Catalog
  papers : FixedArray[Paper]
  families : FixedArray[Family]
  selected : FixedArray[Int32]
  choose : (FixedArray[Int32]) -> Unit
  notify : (String) -> Unit
  empty : @r.Opaque
  describe : (@r.Opaque) -> ReferenceInfo
  reset : (@r.Opaque) -> @r.Opaque
  map_view : (ResearchMap) -> @r.Node
  compare : (@r.Opaque, (@r.Opaque) -> Unit, (Int32) -> Unit) -> @r.Node
  editor : (@r.Opaque, Int32, (@r.Opaque) -> Unit, () -> Unit) -> @r.Node
  modal : (String, String, () -> Unit, @r.Node) -> @r.Node
}

///|
priv struct SurveyInputs {
  tags : TopicFilter
  meeting : String
  year : Int32
  ranges : ResearchRanges
  set_meeting : (String) -> Unit
  set_year : (Int32) -> Unit
  set_ranges : (ResearchRanges) -> Unit
  reset : () -> Unit
}

///|
fn survey_options(v : SurveyInputs) -> @r.Node {
  let items : Array[(String, String)] = [("-1", "全部架构")]
  let count = v.tags.active.length()
  let mut selected = -1
  if count > 1 {
    items.push(("-2", "已选 " + count.to_string() + " 类"))
    selected = -2
  }
  for i in 0..<v.tags.families.length() {
    let name = v.tags.families[i].name
    if count == 1 && name == v.tags.active[0] {
      selected = i
    }
    items.push((i.to_string(), name))
  }
  let family = selector(
    "筛选架构",
    FixedArray::from_array(items[:]),
    selected.to_string(),
    fn(s) {
      let i = numeric_value(s).to_int()
      (v.tags.select)(if i < 0 { [] } else { [v.tags.families[i].name] })
    },
  )
  let meeting = selector(
    "筛选会议",
    [("all", "全部会议"), ("ISSCC", "ISSCC"), ("VLSI", "VLSI")],
    v.meeting,
    v.set_meeting,
  )
  let years = FixedArray::makei(30, fn(i) {
    if i == 0 {
      return ("1997", "全部年份")
    }
    let year = (2027 - i).to_string()
    (year, year + " 年起")
  })
  let since = selector("筛选年份", years, v.year.to_string(), fn(s) {
    (v.set_year)(numeric_value(s).to_int())
  })
  div("survey-options", [
    family,
    meeting,
    since,
    toolbar_action("plain", "", "重置", v.reset),
  ])
}

///|
fn search_box(q : String, library : Bool, query : (String) -> Unit) -> @r.Node {
  let hint = if library {
    "标题、作者、DOI、技术词…"
  } else {
    "搜索标题、作者、DOI…"
  }
  let input = attrs()
    .set("aria-label", "搜索文献")
    .set("placeholder", hint)
    .set("value", q)
    .set("onChange", fn(e : @r.Event) { query(e.value()) })
  let clear = if q != "" {
    icon_button("清空搜索", glyph("X"), fn() { query("") }, "", false)
  } else {
    @r.empty()
  }
  h("label", cls("search-input"), [
    glyph("Search"),
    h("input", input, []),
    clear,
  ])
}

///|
fn collection_filter(
  io : ResearchIO,
  f : SurveyInputs,
  source : String,
  change : (String) -> Unit,
  query : @r.Node,
  articles : Int32,
  records : Int32,
) -> @r.Node {
  let library = io.id == "library"
  let map = io.id == "map"
  let tabs = if library {
    segments(
      [
        ("topic", "NS-SAR 专题 · " + articles.to_string() + " 篇"),
        ("survey", "ADC 性能表 · " + records.to_string() + " 条"),
      ],
      source,
      change,
    )
  } else {
    @r.empty()
  }
  let compare = if io.id == "compare" {
    @r.empty()
  } else {
    h("a", cls("button sm primary").set("href", "#compare"), [
      glyph("GitCompareArrows"),
      txt("对比 (" + io.selected.length().to_string() + ")"),
    ])
  }
  let style = "card research-filter" +
    (if library { " library-filter" } else if map { " map-filter" } else { "" })
  div(style, [
    tabs,
    query,
    if library && source == "topic" {
      @r.empty()
    } else {
      survey_options(f)
    },
    compare,
    if map {
      research_ranges(f.ranges, f.set_ranges)
    } else {
      @r.empty()
    },
    if map {
      @r.render(family_switches, f.tags)
    } else {
      @r.empty()
    },
  ])
}
