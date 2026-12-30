///|
pub(all) struct ProjectReader {
  begin : Double
  modern : Bool
  allows : (Int32) -> Bool
  take : (String, Double, Double, Double, Bool) -> Double
  empty : () -> Bool
  complete : () -> Bool
}

///|
#export_name("projectReader")
pub fn project_reader(header : Bytes, size : Double) -> ProjectReader? {
  guard @session.Manifest::open(header, size) is Some(m) else { return None }
  Some({
    begin: m.begin(),
    modern: m.allows_demos(),
    allows: fn(index) { m.can_reference(index) },
    take: fn(kind, offset, length, sum, known) {
      m
      .take(kind, offset, length, if known { Some(sum) } else { None })
      .unwrap_or(-1.0)
    },
    empty: fn() { m.empty() },
    complete: fn() { m.complete() },
  })
}

///|
pub(all) struct ProjectWriter {
  demo : (Int32, Int32) -> Unit
  reserve : (Int32, String, Double) -> @session.BlockPlan?
  payload : () -> Double
  header : (Int32) -> Bytes?
}

///|
#export_name("projectWriter")
pub fn project_writer() -> ProjectWriter {
  let w = @session.Writer::new()
  {
    demo: fn(slot, id) { w.demo(slot, id) },
    reserve: fn(id, kind, size) { w.reserve(id, kind, size) },
    payload: fn() { w.payload_bytes() },
    header: fn(n) { w.header(n) },
  }
}
