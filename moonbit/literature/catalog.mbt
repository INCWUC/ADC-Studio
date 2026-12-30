///|
/// Citation fields come from the reviewed offline catalog. An empty string
/// represents a missing metadata field. Keep BibTeX exactly as supplied.
pub(all) struct Citation {
  id : String
  year : Int32
  kind : String
  title : String
  authors : String
  venue : String
  short : String
  volume : String
  issue : String
  pages : String
  doi : String
  url : String
  copy : String
  scope : String
  architecture : String
  tags : FixedArray[String]
  reading : String
  contribution : String
  bib : String
}

///|
pub(all) struct PointReference {
  id : String
  year : Int32
  venue : String
  doi : String
  title : String
  authors : String
}

///|
pub fn PointReference::label(p : PointReference) -> String {
  p.venue + " " + p.year.to_string() + " " + p.id
}

///|
pub(all) struct Article {
  position : Int32
  doc : Citation
  points : FixedArray[Int32]
  text : String
}

///|
pub(all) struct Catalog {
  articles : FixedArray[Article]
  linked : Int32
  years : FixedArray[Int32]
  venues : FixedArray[String]
}

///|
/// Index technical terms separately from bibliographic fields. For
/// example, an author's initials should not introduce an EF tag.
/// The caller supplies Unicode normalization and locale collation.
pub fn catalog(
  points : FixedArray[PointReference],
  docs : FixedArray[Citation],
  fold : (String) -> String,
  collate : (String, String) -> Int32,
) -> Catalog {
  let source = FixedArray::makei(points.length(), fn(i) {
    let p = points[i]
    publication_doi(p.venue, p.year, p.id, p.doi, p.authors, p.title)
  })
  let links = link_points(
    source,
    FixedArray::makei(docs.length(), fn(i) { docs[i].doi }),
  )
  let entries : Array[Article] = []
  let mut linked = 0
  let years : Array[Int32] = []
  let venues : Array[String] = []
  for position in 0..<docs.length() {
    let d = docs[position]
    let ids = links[position]
    if ids.length() > 0 {
      linked += 1
    }
    if !years.contains(d.year) {
      years.push(d.year)
    }
    if !venues.contains(d.short) {
      venues.push(d.short)
    }
    let technical = [
      d.title,
      d.architecture,
      d.tags[:].join(" "),
      d.contribution,
    ]
    let meta = [
      d.id,
      d.authors,
      d.year.to_string(),
      d.doi,
      d.venue,
      d.short,
      d.kind,
      d.scope,
      d.reading,
    ]
    for i in ids {
      meta.push(points[i].id)
    }
    let text = index_text(fold(technical.join(" "))) +
      " " +
      normalize(fold(meta.join(" ")))
    entries.push({ position, doc: d, points: ids, text, })
  }
  entries.sort_by(fn(a, b) {
    let k = b.doc.year.compare(a.doc.year)
    if k != 0 {
      return k
    }
    let annotated_a = a.doc.contribution != ""
    let annotated_b = b.doc.contribution != ""
    if annotated_a != annotated_b {
      return if annotated_a { -1 } else { 1 }
    }
    a.doc.id.compare(b.doc.id)
  })
  years.sort_by(fn(a, b) { b.compare(a) })
  venues.sort_by(collate)
  {
    articles: FixedArray::from_array(entries[:]),
    linked,
    years: FixedArray::from_array(years[:]),
    venues: FixedArray::from_array(venues[:]),
  }
}

///|
pub(all) struct LibraryFilter {
  scope : String
  year : Int32
  content : String
  topic : String
  venue : String
}

///|
pub fn LibraryFilter::matches(
  f : LibraryFilter,
  entry : Article,
  topic : (String) -> Bool,
) -> Bool {
  let d = entry.doc
  if (f.scope != "" && f.scope != d.scope) ||
    (f.year != 0 && d.year != f.year) ||
    (f.venue != "" && f.venue != d.short) {
    return false
  }
  let include_row = match f.content {
    "note" => d.contribution != ""
    "copy" => d.copy != ""
    "full" => d.reading.contains("全文")
    "abstract" => d.reading == "摘要"
    "meta" => d.reading == "题录"
    "point" => entry.points.length() > 0
    "new" => entry.points.length() == 0
    _ => true
  }
  include_row && topic(entry.text)
}

///|
pub fn Citation::reference(d : Citation) -> String {
  let parts = [d.venue]
  if !d.venue.contains(d.year.to_string()) {
    parts.push(d.year.to_string())
  }
  if d.volume != "" {
    parts.push("Vol. " + d.volume)
  }
  if d.issue != "" {
    parts.push("No. " + d.issue)
  }
  if d.pages != "" {
    parts.push("pp. " + d.pages)
  }
  parts.join(" · ")
}

///|
pub fn bibtex(entries : FixedArray[Article]) -> String {
  let out = StringBuilder()
  for i in 0..<entries.length() {
    if i > 0 {
      out.write_char('\n')
    }
    out.write_string(entries[i].doc.bib)
    out.write_char('\n')
  }
  out.to_string()
}
