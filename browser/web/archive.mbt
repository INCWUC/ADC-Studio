///|
/// A descriptor contains either a reference index or a fully validated
/// byte range. The browser only materializes Blobs and typed views.
pub(all) struct ProjectBlock {
  kind : String
  index : Int32
  offset : Double
  size : Double
  name : String
  sum : Double
}

///|
fn read_block(m : @session.Manifest, v : Field, demos : Int32) -> ProjectBlock? {
  let kind = v.get("adcBlock").string()
  let base : ProjectBlock = {
    kind,
    index: -1,
    offset: 0,
    size: 0,
    name: "",
    sum: -1,
  }
  match kind {
    "nan" => Some(base)
    "ref" => {
      guard m.reference(v.get("index").number()) is Some(index) else {
        return None
      }
      Some({ ..base, index, })
    }
    "demo1" => {
      guard m.demo(v.get("id").number(), demos) is Some(index) else {
        return None
      }
      Some({ ..base, index, })
    }
    "f64" | "file" => {
      let filename = v.get("name")
      if kind == "file" &&
        (filename.kind() != "string" || filename.string().length() > 1024) {
        return None
      }
      let check = v.get("sum")
      let sum = if kind == "f64" && !check.missing() {
        Some(check.number())
      } else {
        None
      }
      let size = v.get("size").number()
      guard m.take(kind, v.get("offset").number(), size, sum) is Some(offset) else {
        return None
      }
      Some({
        ..base,
        offset,
        size,
        name: filename.string(),
        sum: sum.unwrap_or(-1.0),
      })
    }
    _ => None
  }
}

///|
pub(all) struct ProjectReader {
  begin : Double
  read : (Field) -> ProjectBlock?
  empty : () -> Bool
  complete : () -> Bool
}

///|
#export_name("projectReader")
pub fn project_reader(
  header : Bytes,
  size : Double,
  demos : Int32,
) -> ProjectReader? {
  guard @session.Manifest::open(header, size) is Some(m) else { return None }
  Some({
    begin: m.begin(),
    read: fn(v) { read_block(m, v, demos) },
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
