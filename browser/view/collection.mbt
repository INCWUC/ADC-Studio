///|
priv struct CandidateSet {
  papers : FixedArray[Paper]
  articles : FixedArray[@literature.Article]
}

///|
fn query_research(io : ResearchIO, q : String) -> CandidateSet {
  let matches = @literature.matcher(@format.normalized_unicode(q))
  let papers = io.papers.iter().filter(fn(p) { matches(p.text) }).to_array()
  let entries = if io.id == "library" {
    io.catalog.articles.iter().filter(fn(a) { matches(a.text) }).to_array()
  } else {
    []
  }
  {
    papers: FixedArray::from_array(papers[:]),
    articles: FixedArray::from_array(entries[:]),
  }
}

///|
#export_name("researchPage")
pub fn research_page(io : ResearchIO) -> @r.Node {
  let id = io.id
  let map = id == "map"
  let library = id == "library"
  let (q, search) = tool(id + "-query", "")
  let none : FixedArray[String] = []
  let (types, filter) = tool(id + "-types", none)
  let (all, set_all) = tool(id + "-all-types", false)
  let defaults : ResearchRanges = { fs: band_default(), bw: band_default(), }
  let (ranges, set_ranges) = tool(id + "-ranges", defaults)
  let (venue, meeting) = tool(id + "-venue", "all")
  let (since, year) = tool(id + "-year", 1997)
  let (page, flip) = tool(id + "-page", 1)
  let (sort, by) = tool(id + "-sort", "year")
  let (comparison, save) = tool("map-benchmark", io.empty)
  let bench = if map { comparison } else { io.empty }
  let info = @r.memo(bench, fn() { (io.describe)(bench) })
  let (editor, edit) = @r.use_state(-1)
  let (source, set_source) = tool("library-source", "topic")
  let (article_page, turn) = tool("library-topic-page", 1)
  let (open_article, article) = @r.use_state(-1)
  let (point, focus) = @r.use_state(-1)
  let candidates = @r.memo_all([@r.dep(q), @r.dep(id)], fn() {
    query_research(io, q)
  })
  let matched = @r.memo_all(
    [
      @r.dep(candidates),
      @r.dep(types),
      @r.dep(all),
      @r.dep(venue),
      @r.dep(since),
      @r.dep(ranges),
      @r.dep(sort),
      @r.dep(info),
    ],
    fn() {
      survey_search(
        candidates.papers,
        types,
        all,
        venue,
        since,
        ranges,
        sort,
        info.design,
        info.factor,
        info.nearby,
      )
    },
  )
  fn update(next : @r.Opaque) -> Unit {
    save(next)
    flip(1)
  }
  fn reset() -> Unit {
    search("")
    meeting("all")
    filter([])
    set_all(false)
    set_ranges(defaults)
    if map && info.design is Some(_) {
      save((io.reset)(bench))
    }
    year(1997)
    flip(1)
    by("year")
  }
  fn query(value : String) -> Unit {
    search(value)
    flip(1)
    if library {
      turn(1)
    }
  }
  fn show(p : Paper) -> Unit {
    focus(p.index)
  }
  fn open_point(i : Int32) -> Unit {
    article(-1)
    focus(i)
  }
  fn read_doc(d : @literature.Article) -> Unit {
    for i in 0..<io.catalog.articles.length() {
      if io.catalog.articles[i].position == d.position {
        article(i)
        break
      }
    }
  }
  let choice : SurveySelection = {
    papers: io.papers,
    originals: io.points,
    selected: io.selected,
    choose: io.choose,
    notify: io.notify,
    detail: show,
  }
  let tags : TopicFilter = {
    families: io.families,
    active: types,
    all,
    match_all: fn(v) {
      set_all(v)
      flip(1)
    },
    select: fn(values) {
      filter(values)
      if values.length() < 2 {
        set_all(false)
      }
      flip(1)
    },
  }
  let inputs : SurveyInputs = {
    tags,
    meeting: venue,
    year: since,
    ranges,
    reset,
    set_meeting: fn(v) {
      meeting(v)
      flip(1)
    },
    set_year: fn(v) {
      year(v)
      flip(1)
    },
    set_ranges: fn(v) {
      set_ranges(v)
      flip(1)
    },
  }
  let controls = collection_filter(
    io,
    inputs,
    source,
    set_source,
    search_box(q, library, query),
    candidates.articles.length(),
    candidates.papers.length(),
  )
  let content = if library && source == "topic" {
    @r.render(article_list, {
      catalog: io.catalog,
      points: io.points,
      results: candidates.articles,
      show: read_doc,
      openPoint: open_point,
      page: article_page,
      flip: turn,
      clear: fn() { query("") },
    })
  } else {
    let scatter = if map {
      (io.map_view)({
        bench,
        list: matched.list,
        peers: matched.peers,
        active: types,
        ranges,
        show,
        update,
        edit: fn() { edit(info.index) },
        add: fn() { edit(info.count) },
      })
    } else {
      @r.empty()
    }
    let compare = if info.group {
      (io.compare)(bench, update, edit)
    } else {
      @r.empty()
    }
    let table = survey_table({
      list: matched.list,
      choice,
      active: types,
      families: io.families,
      design: info.design,
      nearby: info.nearby,
      page,
      flip,
      sort,
      order: by,
      reset,
    })
    @r.fragment([scatter, compare, table])
  }
  let design = if editor >= 0 {
    (io.editor)(
      bench,
      editor,
      fn(next) {
        update(next)
        if info.design is None {
          by("nearest")
        } else if sort == "nearest" && (io.describe)(next).design is None {
          by("year")
        }
        edit(-1)
      },
      fn() { edit(-1) },
    )
  } else {
    @r.empty()
  }
  let detail = if point >= 0 && point < io.papers.length() {
    let p = io.papers[point]
    let title = p.venue + " " + p.year.to_string() + "　·　" + p.id
    let close = fn() { focus(-1) }
    let related = fn() {
      if p.article is Some(linked) {
        for i in 0..<io.catalog.articles.length() {
          if io.catalog.articles[i].doc.id == linked.id {
            article(i)
            break
          }
        }
      }
    }
    (io.modal)(
      title,
      "measurement",
      close,
      survey_detail(choice, p, related, close),
    )
  } else if open_article >= 0 && open_article < io.catalog.articles.length() {
    let entry = io.catalog.articles[open_article]
    let d = entry.doc
    let title = d.id + "　·　" + d.kind + "　·　" + d.reading
    (io.modal)(
      title,
      "citation",
      fn() { article(-1) },
      citation_detail(entry, io.points, open_point),
    )
  } else {
    @r.empty()
  }
  let p = cls("stack")
  if library {
    ignore(p.set("data-manual-view", source))
  }
  h("div", p, [
    if id == "compare" {
      survey_compare(choice)
    } else {
      @r.empty()
    },
    controls,
    content,
    design,
    detail,
  ])
}
