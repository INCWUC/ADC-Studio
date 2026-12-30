///|
fn example_citation() -> @literature.Citation {
  {
    id: "P2",
    year: 2024,
    kind: "journal",
    title: "Passive noise-shaped SAR",
    authors: "B",
    venue: "Transactions",
    short: "T",
    volume: "",
    issue: "",
    pages: "",
    doi: "test/x",
    url: "",
    copy: "",
    scope: "核心候选",
    architecture: "EF",
    tags: ["SAR"],
    reading: "摘要",
    contribution: "",
    bib: "@article{P2}",
  }
}

///|
test "a single paper can correspond to multiple operating points, while metadata-only entries stay searchable" {
  let a = example_citation()
  let b = {
    ..a,
    id: "P3",
    doi: "",
    contribution: "电路",
    bib: "@article{P3}",
  }
  let point : @literature.PointReference = {
    id: "A.111",
    venue: "Demo",
    year: 2024,
    doi: "TEST/X",
    title: "Title",
    authors: "B",
  }
  let catalog = @literature.catalog(
    [point, { ..point, id: "A.112", }],
    [a, b],
    fn(s) { s.to_lower() },
    fn(a, b) { a.compare(b) },
  )
  assert_eq(catalog.articles[0].doc.id, "P3")
  assert_eq(catalog.linked, 1)
  assert_eq(catalog.articles[1].points.length(), 2)
  let f : @literature.LibraryFilter = {
    year: 2024,
    scope: "",
    venue: "T",
    content: "point",
    topic: "",
  }
  assert_true(f.matches(catalog.articles[1], @literature.matcher("EF A.112")))
  assert_false(f.matches(catalog.articles[0], @literature.matcher("")))
  assert_true(
    { ..f, content: "new", }.matches(
      catalog.articles[0],
      @literature.matcher("无源"),
    ),
  )
  assert_eq(
    @literature.bibtex(catalog.articles),
    "@article{P3}\n\n@article{P2}\n",
  )
}

///|
test "citation labels omit absent volume fields and avoid a repeated year" {
  let d = example_citation()
  assert_eq(d.reference(), "Transactions · 2024")
  let c = { ..d, venue: "Meeting 2024", volume: "2", pages: "10-20", }
  assert_eq(c.reference(), "Meeting 2024 · Vol. 2 · pp. 10-20")
  let empty = @literature.catalog([], [], fn(v) { v }, fn(a, b) { a.compare(b) })
  assert_eq(empty.articles.length(), 0)
  assert_eq(@literature.bibtex(empty.articles), "")
}
