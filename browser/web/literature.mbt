///|
extern "js" fn normalized_unicode(text : String) -> String =
  #| text=>text.normalize("NFKC").toLowerCase()

///|
#export_name("searchIndex")
pub fn index_text(text : String) -> String {
  @literature.index_text(normalized_unicode(text))
}

///|
#export_name("normalizedText")
pub fn normalize_text(text : String) -> String {
  @literature.normalize(normalized_unicode(text))
}

///|
#export_name("matcher")
pub fn matcher(query : String) -> (String) -> Bool {
  @literature.matcher(normalized_unicode(query))
}

///|
#export_name("publicationDoi")
pub fn publication_doi(
  venue : String,
  year : Int32,
  id : String,
  doi : String,
  authors : String,
  title : String,
) -> String {
  @literature.publication_doi(venue, year, id, doi, authors, title)
}

///|
#export_name("linkPoints")
pub fn link_points(
  points : FixedArray[String],
  docs : FixedArray[String],
) -> FixedArray[FixedArray[Int32]] {
  @literature.link_points(points, docs)
}

///|
extern "js" fn compare_venues(a : String, b : String) -> Int32 =
  #| (a,b)=>a.localeCompare(b,"en")

///|
#export_name("publicationCatalog")
pub fn publication_catalog(
  points : FixedArray[@literature.PointReference],
  docs : FixedArray[@literature.Citation],
) -> @literature.Catalog {
  @literature.catalog(points, docs, normalized_unicode, compare_venues)
}
